const sdk = require('node-appwrite');

/**
 * DIROLE - Delete Expired Stories Function
 * Runs periodically to delete expired story documents and their Storage files.
 */
function extractStorageInfo(photoUrl) {
    if (!photoUrl || typeof photoUrl !== 'string') return null;
    const match = photoUrl.match(/\/storage\/buckets\/([^/]+)\/files\/([^/]+)\//);
    if (!match) return null;
    return { bucketId: match[1], fileId: match[2] };
}

module.exports = async (context) => {
    const endpoint =
        process.env.OVERRIDE_ENDPOINT ||
        process.env.APPWRITE_FUNCTION_ENDPOINT ||
        'https://nyc.cloud.appwrite.io/v1';
    const projectId = process.env.APPWRITE_FUNCTION_PROJECT_ID;
    const apiKey = process.env.APPWRITE_FUNCTION_API_KEY || context.req?.headers?.['x-appwrite-key'];

    if (!projectId || !apiKey) {
        context.error('Missing APPWRITE_FUNCTION_PROJECT_ID or APPWRITE_FUNCTION_API_KEY.');
        return context.res.json({ success: false, error: 'Missing required Appwrite credentials' }, 500);
    }

    const client = new sdk.Client()
        .setEndpoint(endpoint)
        .setProject(projectId)
        .setKey(apiKey);

    const databases = new sdk.Databases(client);
    const storage = new sdk.Storage(client);

    const databaseId = process.env.DATABASE_ID || '697cfe870008e83e4e81';
    const collectionId = 'stories';

    try {
        const now = new Date().toISOString();
        let totalDeleted = 0;
        let filesDeleted = 0;
        let cursor = null;

        while (true) {
            const queries = [
                sdk.Query.limit(100),
                sdk.Query.lessThan('expires_at', now)
            ];
            if (cursor) {
                queries.push(sdk.Query.cursorAfter(cursor));
            }

            const response = await databases.listDocuments(databaseId, collectionId, queries);
            if (response.documents.length === 0) {
                break;
            }

            const results = await Promise.all(
                response.documents.map(async (doc) => {
                    try {
                        const storageInfo = extractStorageInfo(doc.photo_url);
                        if (storageInfo) {
                            try {
                                await storage.deleteFile(storageInfo.bucketId, storageInfo.fileId);
                                filesDeleted++;
                            } catch (fileErr) {
                                // Ignore 404 (already deleted), log other errors
                                if (fileErr.code !== 404) {
                                    context.error(`Failed to delete file ${storageInfo.fileId}: ${fileErr.message}`);
                                }
                            }
                        }

                        await databases.deleteDocument(databaseId, collectionId, doc.$id);
                        return true;
                    } catch (delErr) {
                        context.error(`Failed to delete story ${doc.$id}: ${delErr.message}`);
                        return false;
                    }
                })
            );

            const deletedCount = results.filter(Boolean).length;
            totalDeleted += deletedCount;
            context.log(`Batch processed. Deleted: ${deletedCount}/${response.documents.length}`);

            // Prevent infinite loop if some or all documents fail to delete
            if (deletedCount < response.documents.length) {
                cursor = response.documents[response.documents.length - 1].$id;
            }
            if (response.documents.length < 100) {
                break;
            }
        }

        context.log(`Success: Deleted ${totalDeleted} expired stories and ${filesDeleted} storage files.`);

        return context.res.json({
            success: true,
            deleted: totalDeleted,
            filesDeleted,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        context.error(`Error during cleanup: ${err.message}`);
        return context.res.json({ success: false, error: err.message }, 500);
    }
};
