
import { Client, Storage, Permission, Role } from 'node-appwrite';

const ENDPOINT = process.env.APPWRITE_ENDPOINT || 'https://nyc.cloud.appwrite.io/v1';
const PROJECT_ID = process.env.APPWRITE_PROJECT_ID || '';
const BUCKET_ID = process.env.APPWRITE_BUCKET_ID || 'avatars';

const API_KEY = process.env.APPWRITE_API_KEY;

if (!API_KEY || !PROJECT_ID) {
    console.error("❌ Erro: APPWRITE_API_KEY e APPWRITE_PROJECT_ID são obrigatórias.");
    process.exit(1);
}

const client = new Client()
    .setEndpoint(ENDPOINT)
    .setProject(PROJECT_ID)
    .setKey(API_KEY);

const storage = new Storage(client);

async function setupStorage() {
    console.log(`🔌 Conectando ao Appwrite Storage [Bucket: ${BUCKET_ID}]...`);

    try {
        // Check buckets
        const buckets = await storage.listBuckets();
        console.log("📂 Buckets encontrados:", buckets.total);
        buckets.buckets.forEach(b => {
            console.log(` - [${b.$id}] ${b.name} (Enabled: ${b.enabled})`);
            // Update permissions for ANY existing bucket just in case
        });

        const targetBucket = buckets.buckets.find(b => b.$id === BUCKET_ID);
        if (!targetBucket) {
            console.log(`⚠️ Bucket '${BUCKET_ID}' não encontrado. Crie-o no Console do Appwrite ou via scripts/appwrite_init.js.`);
            return;
        }

        // Atualiza permissões com File Security habilitado para impedir que usuários alterem/apaguem arquivos de terceiros
        console.log(`🔄 Atualizando permissões do bucket '${BUCKET_ID}'...`);
        await storage.updateBucket(
            BUCKET_ID,
            targetBucket.name || 'Avatars',
            [
                Permission.read(Role.any()),     // Leitura pública para exibir avatares/stories no app
                Permission.create(Role.users())  // Apenas usuários autenticados podem fazer upload
            ],
            true, // File Security habilitado: update/delete ficam restritos às permissões do próprio arquivo (dono)
            true, // Enabled
            10 * 1024 * 1024, // Max 10MB por arquivo
            ['jpg', 'png', 'gif', 'jpeg', 'webp']
        );

        console.log(`✅ Bucket '${BUCKET_ID}' configurado com leitura pública e fileSecurity=true.`);

    } catch (error) {
        console.error("❌ Erro ao configurar storage:", error.message);
    }
}

setupStorage();
