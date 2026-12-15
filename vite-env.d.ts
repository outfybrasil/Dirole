/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL: string;
    readonly VITE_SUPABASE_ANON_KEY: string;
    readonly VITE_SUPABASE_AVATARS_BUCKET?: string;
    readonly VITE_APP_URL?: string;
    readonly VITE_FOURSQUARE_API_KEY?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
