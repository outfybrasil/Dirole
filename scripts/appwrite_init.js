/**
 * DIROLE - Appwrite Auto-Init Script
 * --------------------------------
 * Este script automatiza a criação do banco de dados, coleções e atributos no Appwrite Cloud.
 * 
 * Como usar:
 * 1. Instale o SDK de servidor: npm install node-appwrite
 * 2. Configure as variáveis de ambiente ou edite os valores abaixo.
 * 3. Execute: node scripts/appwrite_init.js
 */

import { Client, Databases, Storage, Permission, Role } from 'node-appwrite';

// --- CONFIGURAÇÃO ---
const CONFIG = {
    endpoint: process.env.APPWRITE_ENDPOINT || 'https://nyc.cloud.appwrite.io/v1',
    projectId: process.env.APPWRITE_PROJECT_ID || '',
    apiKey: process.env.APPWRITE_API_KEY || '',
    databaseId: process.env.APPWRITE_DATABASE_ID || '',
    databaseName: 'Dirole'
};

if (!CONFIG.projectId || !CONFIG.apiKey || !CONFIG.databaseId) {
    console.error('❌ Erro: Defina APPWRITE_PROJECT_ID, APPWRITE_DATABASE_ID e APPWRITE_API_KEY nas variáveis de ambiente.');
    process.exit(1);
}

const client = new Client()
    .setEndpoint(CONFIG.endpoint)
    .setProject(CONFIG.projectId)
    .setKey(CONFIG.apiKey);

const databases = new Databases(client);
const storage = new Storage(client);

// --- DEFINIÇÃO DO SCHEMA ---
const COLLECTIONS = [
    {
        id: 'profiles',
        name: 'Perfis de Usuário',
        attributes: [
            { key: 'userId', type: 'string', size: 255, required: true },
            { key: 'name', type: 'string', size: 255, required: true },
            { key: 'nickname', type: 'string', size: 255, required: false },
            { key: 'email', type: 'string', size: 255, required: false },
            { key: 'avatar', type: 'string', size: 255, required: false, default: '😎' },
            { key: 'points', type: 'integer', required: false, default: 0 },
            { key: 'xp', type: 'integer', required: false, default: 0 },
            { key: 'level', type: 'integer', required: false, default: 1 },
            { key: 'gender', type: 'string', size: 50, required: false, default: 'Outro' },
            { key: 'badges', type: 'string', size: 2000, required: false, default: '[]' },
            { key: 'favorites', type: 'string', size: 2000, required: false, default: '[]' }
        ],
        indexes: [
            { key: 'idx_userId', type: 'unique', attributes: ['userId'] },
            { key: 'idx_nickname', type: 'unique', attributes: ['nickname'] }
        ]
    },
    {
        id: 'locations',
        name: 'Locais/Roles',
        attributes: [
            { key: 'name', type: 'string', size: 255, required: true },
            { key: 'address', type: 'string', size: 500, required: false },
            { key: 'type', type: 'string', size: 100, required: true },
            { key: 'lat', type: 'float', required: true, min: -90, max: 90 },
            { key: 'lng', type: 'float', required: true, min: -180, max: 180 },
            { key: 'image_url', type: 'string', size: 500, required: false },
            { key: 'verified', type: 'boolean', required: false, default: false },
            { key: 'votes_for_verification', type: 'integer', required: false, default: 0 },
            { key: 'is_official', type: 'boolean', required: false, default: false },
            { key: 'owner_id', type: 'string', size: 255, required: false },
            { key: 'official_description', type: 'string', size: 1000, required: false },
            { key: 'instagram', type: 'string', size: 255, required: false },
            { key: 'whatsapp', type: 'string', size: 255, required: false },
            { key: 'stats', type: 'string', size: 2000, required: false, default: '{}' }
        ]
    },
    {
        id: 'reviews',
        name: 'Avaliações',
        attributes: [
            { key: 'locationId', type: 'string', size: 255, required: true },
            { key: 'userId', type: 'string', size: 255, required: true },
            { key: 'userName', type: 'string', size: 255, required: false },
            { key: 'userAvatar', type: 'string', size: 255, required: false },
            { key: 'price', type: 'integer', required: false, default: 0 },
            { key: 'crowd', type: 'integer', required: false, default: 0 },
            { key: 'vibe', type: 'integer', required: false, default: 0 },
            { key: 'gender', type: 'integer', required: false, default: 0 },
            { key: 'comment', type: 'string', size: 1000, required: false }
        ]
    },
    {
        id: 'friendships',
        name: 'Relacionamentos/Amigos',
        attributes: [
            { key: 'requester_id', type: 'string', size: 255, required: true },
            { key: 'receiver_id', type: 'string', size: 255, required: true },
            { key: 'status', type: 'string', size: 50, required: true, default: 'pending' }
        ]
    },
    {
        id: 'invites',
        name: 'Convites para Rolê',
        attributes: [
            { key: 'from_user_id', type: 'string', size: 255, required: true },
            { key: 'to_user_id', type: 'string', size: 255, required: true },
            { key: 'location_id', type: 'string', size: 255, required: true },
            { key: 'location_name', type: 'string', size: 255, required: true },
            { key: 'message', type: 'string', size: 500, required: false, default: 'Bora?' },
            { key: 'status', type: 'string', size: 50, required: false, default: 'pending' }
        ]
    },
    {
        id: 'reports',
        name: 'Denúncias',
        attributes: [
            { key: 'targetId', type: 'string', size: 255, required: true },
            { key: 'targetType', type: 'string', size: 50, required: true },
            { key: 'reporterId', type: 'string', size: 255, required: true },
            { key: 'reason', type: 'string', size: 500, required: true },
            { key: 'status', type: 'string', size: 50, required: false, default: 'open' }
        ]
    },
    {
        id: 'stories',
        name: 'Dirole Stories',
        attributes: [
            { key: 'user_id', type: 'string', size: 255, required: true },
            { key: 'user_name', type: 'string', size: 255, required: true },
            { key: 'user_nickname', type: 'string', size: 255, required: false },
            { key: 'user_avatar', type: 'string', size: 500, required: true },
            { key: 'location_id', type: 'string', size: 255, required: true },
            { key: 'location_name', type: 'string', size: 255, required: true },
            { key: 'photo_url', type: 'string', size: 1000, required: true },
            { key: 'created_at', type: 'string', size: 50, required: true },
            { key: 'expires_at', type: 'string', size: 50, required: true },
            { key: 'viewed_by', type: 'string', size: 10000, required: true }
        ],
        indexes: [
            { key: 'idx_location_id', type: 'key', attributes: ['location_id'] },
            { key: 'idx_expires_at', type: 'key', attributes: ['expires_at'] }
        ]
    }
];

// --- CORE FUNCTIONS ---

async function setup() {
    console.log("🚀 Iniciando Setup do Appwrite...");

    try {
        // 1. Criar Banco
        try {
            await databases.create(CONFIG.databaseId, CONFIG.databaseName);
            console.log(`✅ Banco de Dados '${CONFIG.databaseName}' criado.`);
        } catch (e) {
            console.log(`ℹ️ Banco de Dados já existe ou erro: ${e.message}`);
        }

        // 2. Criar Coleções e Atributos
        for (const col of COLLECTIONS) {
            console.log(`\n--- Configurando Coleção: ${col.id} ---`);

            try {
                const isPrivateCollection = ['friendships', 'invites', 'reports'].includes(col.id);
                const collectionPermissions = [
                    Permission.create(Role.users()),
                    ...(isPrivateCollection ? [] : [Permission.read(Role.any())])
                ];
                await databases.createCollection(
                    CONFIG.databaseId,
                    col.id,
                    col.name,
                    collectionPermissions,
                    true // documentSecurity enabled so document-level owner permissions apply
                );
                console.log(`✅ Coleção '${col.id}' criada.`);
            } catch (e) {
                console.log(`ℹ️ Coleção '${col.id}' info: ${e.message}`);
            }

            // Atributos
            for (const attr of col.attributes) {
                try {
                    if (attr.type === 'string') {
                        await databases.createStringAttribute(CONFIG.databaseId, col.id, attr.key, attr.size, attr.required, attr.default);
                    } else if (attr.type === 'integer') {
                        await databases.createIntegerAttribute(CONFIG.databaseId, col.id, attr.key, attr.required, 0, 1000000, attr.default);
                    } else if (attr.type === 'float') {
                        await databases.createFloatAttribute(
                            CONFIG.databaseId,
                            col.id,
                            attr.key,
                            attr.required,
                            attr.min ?? -180,
                            attr.max ?? 180,
                            attr.default
                        );
                    } else if (attr.type === 'boolean') {
                        await databases.createBooleanAttribute(CONFIG.databaseId, col.id, attr.key, attr.required, attr.default);
                    }
                    console.log(`  - Atributo '${attr.key}' ok.`);
                } catch (e) {
                    console.log(`  - Atributo '${attr.key}' info: ${e.message}`);
                }
            }

            // Índices
            if (col.indexes) {
                for (const idx of col.indexes) {
                    try {
                        await databases.createIndex(CONFIG.databaseId, col.id, idx.key, idx.type, idx.attributes);
                        console.log(`  - Índice '${idx.key}' criado.`);
                    } catch (e) {
                        console.log(`  - Índice '${idx.key}' já existe.`);
                    }
                }
            }
        }

        // 3. Criar Bucket de Armazenamento
        console.log(`\n--- Configurando Storage (Bucket) ---`);
        try {
            await storage.createBucket(
                'avatars',
                'Avatares',
                [
                    Permission.read(Role.any()),
                    Permission.create(Role.users())
                ],
                true // fileSecurity enabled so only the uploader can update/delete their own files
            );
            console.log(`✅ Bucket 'avatars' criado.`);
        } catch (e) {
            console.log(`ℹ️ Bucket 'avatars' info: ${e.message}`);
        }

        console.log("\n✨ Setup finalizado com sucesso!");
        console.log("👉 Lembre-se de configurar as permissões de Bucket e API Keys se necessário.");

    } catch (error) {
        console.error("\n❌ Erro fatal no setup:", error.message);
    }
}

setup();
