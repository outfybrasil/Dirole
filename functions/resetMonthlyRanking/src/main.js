const sdk = require('node-appwrite');

/**
 * DIROLE - Monthly Ranking Reset Function
 * Runs on the 1st day of the month to reset user points and clean up old invites/reports.
 */
async function deleteBatchWithCursor(databases, databaseId, collectionId, baseQueries, context, label) {
    let totalDeleted = 0;
    let cursor = null;

    while (true) {
        const queries = [sdk.Query.limit(100), ...baseQueries];
        if (cursor) {
            queries.push(sdk.Query.cursorAfter(cursor));
        }

        const response = await databases.listDocuments(databaseId, collectionId, queries);
        if (response.documents.length === 0) break;

        const results = await Promise.all(
            response.documents.map(async (doc) => {
                try {
                    await databases.deleteDocument(databaseId, collectionId, doc.$id);
                    return true;
                } catch (err) {
                    context.error(`[${label}] Failed to delete ${doc.$id}: ${err.message}`);
                    return false;
                }
            })
        );

        const deletedCount = results.filter(Boolean).length;
        totalDeleted += deletedCount;
        context.log(`[${label}] Batch: deleted ${deletedCount}/${response.documents.length}`);

        // Prevent infinite loop when any document fails to delete
        if (deletedCount < response.documents.length) {
            cursor = response.documents[response.documents.length - 1].$id;
        }
        if (response.documents.length < 100) {
            break;
        }
    }

    return totalDeleted;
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
    const databaseId = process.env.DATABASE_ID || '697cfe870008e83e4e81';
    const collectionId = 'profiles';

    context.log('--- DIROLE SEASON RESET STARTED ---');

    try {
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        const cutoffDate = thirtyDaysAgo.toISOString();

        // --- STEP 1: RESET USER POINTS (batched concurrency) ---
        context.log('Step 1: Resetting user points...');
        let cursor = null;
        let totalUpdated = 0;
        let processed = 0;
        const CONCURRENCY = 15;

        do {
            const queries = [
                sdk.Query.limit(50),
                sdk.Query.notEqual('points', 0)
            ];
            if (cursor) queries.push(sdk.Query.cursorAfter(cursor));

            const response = await databases.listDocuments(databaseId, collectionId, queries);
            if (response.documents.length === 0) break;

            processed += response.documents.length;

            for (let i = 0; i < response.documents.length; i += CONCURRENCY) {
                const chunk = response.documents.slice(i, i + CONCURRENCY);
                const results = await Promise.allSettled(
                    chunk.map((doc) =>
                        databases.updateDocument(databaseId, collectionId, doc.$id, { points: 0 })
                    )
                );
                results.forEach((res, idx) => {
                    if (res.status === 'fulfilled') {
                        totalUpdated++;
                    } else {
                        context.error(`Failed to reset points for ${chunk[idx].$id}: ${res.reason?.message || res.reason}`);
                    }
                });
            }

            cursor = response.documents.length === 50
                ? response.documents[response.documents.length - 1].$id
                : null;
        } while (cursor);

        context.log(`Step 1 Success: Processed ${processed} users. Reset ${totalUpdated} rankings.`);

        // --- STEP 2: CLEANUP OLD INVITES (>30 days) ---
        const inviteDeleted = await deleteBatchWithCursor(
            databases,
            databaseId,
            'invites',
            [sdk.Query.lessThan('$createdAt', cutoffDate)],
            context,
            'Step 2 Invites'
        );

        // --- STEP 3: CLEANUP CLOSED REPORTS (>30 days) ---
        const reportsDeleted = await deleteBatchWithCursor(
            databases,
            databaseId,
            'reports',
            [sdk.Query.equal('status', 'closed'), sdk.Query.lessThan('$createdAt', cutoffDate)],
            context,
            'Step 3 Reports'
        );

        return context.res.json({
            success: true,
            usersProcessed: processed,
            rankingsReset: totalUpdated,
            invitesDeleted: inviteDeleted,
            reportsDeleted: reportsDeleted,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        context.error(`Error during reset: ${err.message}`);
        return context.res.json({ success: false, error: err.message }, 500);
    }
};
