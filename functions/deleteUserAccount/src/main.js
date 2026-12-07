const sdk = require('node-appwrite');

/**
 * DIROLE - Permanent Account Deletion Function (LGPD / Store Compliance)
 * Deletes the authenticated caller's profile, friendships, invites, stories (and files), and Auth user.
 * Caller identity is read exclusively from Appwrite's trusted `x-appwrite-user-id` header.
 */
function extractStorageInfo(url) {
    if (!url || typeof url !== 'string') return null;
    const match = url.match(/\/storage\/buckets\/([^/]+)\/files\/([^/]+)\//);
    if (!match) return null;
    return { bucketId: match[1], fileId: match[2] };
}

async function deleteMatchingDocuments(databases, databaseId, collectionId, baseQueries, context, onDoc) {
    let deleted = 0;
    let cursor = null;

    while (true) {
        const queries = [sdk.Query.limit(100), ...baseQueries];
        if (cursor) queries.push(sdk.Query.cursorAfter(cursor));

        let response;
        try {
            response = await databases.listDocuments(databaseId, collectionId, queries);
        } catch (err) {
            // Skip if collection doesn't exist in this deployment
            if (err.code === 404) break;
            throw err;
        }

        if (response.documents.length === 0) break;

        const results = await Promise.all(
            response.documents.map(async (doc) => {
                try {
                    if (onDoc) await onDoc(doc);
                    await databases.deleteDocument(databaseId, collectionId, doc.$id);
                    return true;
                } catch (err) {
                    context.error(`Failed deleting ${collectionId}/${doc.$id}: ${err.message}`);
                    return false;
                }
            })
        );

        const batchDeleted = results.filter(Boolean).length;
        deleted += batchDeleted;

        if (batchDeleted < response.documents.length) {
            cursor = response.documents[response.documents.length - 1].$id;
        }
        if (response.documents.length < 100) break;
    }

    return deleted;
}

module.exports = async (context) => {
    const endpoint =
        process.env.OVERRIDE_ENDPOINT ||
        process.env.APPWRITE_FUNCTION_ENDPOINT ||
        'https://nyc.cloud.appwrite.io/v1';
    const projectId = process.env.APPWRITE_FUNCTION_PROJECT_ID;
    const apiKey = process.env.APPWRITE_FUNCTION_API_KEY || context.req?.headers?.['x-appwrite-key'];
    const callerUserId = context.req?.headers?.['x-appwrite-user-id'];

    if (!callerUserId) {
        return context.res.json({ success: false, error: 'Unauthorized: missing user context.' }, 401);
    }

    if (!projectId || !apiKey) {
        context.error('Missing APPWRITE_FUNCTION_PROJECT_ID or APPWRITE_FUNCTION_API_KEY.');
        return context.res.json({ success: false, error: 'Server configuration error.' }, 500);
    }

    const client = new sdk.Client()
        .setEndpoint(endpoint)
        .setProject(projectId)
        .setKey(apiKey);

    const databases = new sdk.Databases(client);
    const storage = new sdk.Storage(client);
    const users = new sdk.Users(client);
    const databaseId = process.env.DATABASE_ID || '697cfe870008e83e4e81';

    const deleteStorageUrl = async (url) => {
        const info = extractStorageInfo(url);
        if (!info) return;
        try {
            await storage.deleteFile(info.bucketId, info.fileId);
        } catch (err) {
            if (err.code !== 404) {
                context.error(`Failed deleting storage file ${info.fileId}: ${err.message}`);
            }
        }
    };

    try {
        // 1. Delete profile(s) & avatar file
        await deleteMatchingDocuments(
            databases,
            databaseId,
            'profiles',
            [sdk.Query.equal('userId', callerUserId)],
            context,
            async (doc) => { await deleteStorageUrl(doc.avatar); }
        );

        // 2. Delete friendships (both directions)
        await deleteMatchingDocuments(databases, databaseId, 'friendships', [sdk.Query.equal('requester_id', callerUserId)], context);
        await deleteMatchingDocuments(databases, databaseId, 'friendships', [sdk.Query.equal('receiver_id', callerUserId)], context);

        // 3. Delete invites (both directions)
        await deleteMatchingDocuments(databases, databaseId, 'invites', [sdk.Query.equal('from_user_id', callerUserId)], context);
        await deleteMatchingDocuments(databases, databaseId, 'invites', [sdk.Query.equal('to_user_id', callerUserId)], context);

        // 4. Delete stories & story images
        await deleteMatchingDocuments(
            databases,
            databaseId,
            'stories',
            [sdk.Query.equal('user_id', callerUserId)],
            context,
            async (doc) => { await deleteStorageUrl(doc.photo_url); }
        );

        // 5. Delete reviews authored by user
        await deleteMatchingDocuments(databases, databaseId, 'reviews', [sdk.Query.equal('userId', callerUserId)], context);

        // 6. Permanently delete Appwrite Auth user
        await users.delete(callerUserId);

        context.log(`Account permanently deleted for user ${callerUserId}`);
        return context.res.json({ success: true });
    } catch (err) {
        context.error(`Account deletion failed for ${callerUserId}: ${err.message}`);
        return context.res.json({ success: false, error: 'Falha ao excluir conta.' }, 500);
    }
};
