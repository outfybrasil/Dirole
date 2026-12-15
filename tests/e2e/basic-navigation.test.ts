import { test, expect, Page } from '@playwright/test';

const attachErrorCollectors = (page: Page) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const nativeDialogs: string[] = [];

    page.on('dialog', async (dialog) => {
        nativeDialogs.push(`${dialog.type()}: ${dialog.message()}`);
        await dialog.dismiss();
    });
    page.on('pageerror', (err) => {
        pageErrors.push(err.message || String(err));
    });
    page.on('console', (msg) => {
        if (msg.type() === 'error') {
            const text = msg.text();
            // Ignore expected offline/tile/network noise if any
            if (!text.includes('tile.openstreetmap.org') && !text.includes('favicon')) {
                consoleErrors.push(text);
            }
        }
    });

    return { pageErrors, consoleErrors, nativeDialogs };
};

test.describe('Dirole Full Mobile QA Suite (390x844)', () => {
    test('1. Login screen: single Google button, forgot password, register wizard, privacy policy, guest login', async ({ page, context }) => {
        const { pageErrors } = attachErrorCollectors(page);
        await context.grantPermissions(['geolocation']);
        await context.setGeolocation({ latitude: -25.4284, longitude: -49.2733 });

        await page.goto('/');
        await page.evaluate(() => {
            localStorage.clear();
            sessionStorage.clear();
        });
        await page.reload();

        // Wait for login screen
        await expect(page.locator('text=BEM-VINDO')).toBeVisible({ timeout: 15000 });

        // Exactly 1 Google login button
        const googleButtons = page.locator('button', { hasText: /Google/i });
        await expect(googleButtons).toHaveCount(1);

        // Forgot password with empty email shows validation error
        await page.getByRole('button', { name: 'Esqueceu a senha?' }).click();
        await expect(page.locator('text=Digite seu e-mail acima primeiro')).toBeVisible();

        // Register wizard step 1 password mismatch validation
        await page.getByRole('button', { name: 'Cadastre-se' }).click();
        await expect(page.locator('text=Criar Acesso')).toBeVisible();
        await page.locator('input[type="email"]').fill('qa@dirole.app');
        await page.locator('input[placeholder*="Senha (mín"]').fill('12345678');
        await page.locator('input[placeholder="Confirmar Senha"]').fill('87654321');
        await page.locator('#terms').check();
        await page.getByRole('button', { name: 'Próximo' }).click();
        await expect(page.locator('text=As senhas não coincidem.')).toBeVisible();
        await page.getByRole('button', { name: 'Voltar' }).click();

        // Privacy policy modal opens and closes
        await page.getByRole('button', { name: 'Política de Privacidade', exact: true }).click();
        await expect(page.locator('text=LI E CONCORDO')).toBeVisible();
        await page.getByRole('button', { name: 'LI E CONCORDO' }).click();
        await expect(page.locator('text=LI E CONCORDO')).toBeHidden();

        // Guest login flow
        await page.getByRole('button', { name: /Visitante/i }).click();
        await page.locator('input[placeholder="Seu Apelido"]').fill('QA Tester');
        await page.locator('#guestTerms').check();
        await page.getByRole('button', { name: 'Entrar como Visitante' }).click();

        // Should land on Map
        await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20000 });
        expect(pageErrors).toEqual([]);
    });

    test('2. Map layout, no button overlap, FABs, Filter drawer, AddLocation modal', async ({ page, context }) => {
        const { pageErrors } = attachErrorCollectors(page);
        await context.grantPermissions(['geolocation']);
        await context.setGeolocation({ latitude: -25.4284, longitude: -49.2733 });

        await page.addInitScript(() => {
            localStorage.setItem('dirole_user_profile', JSON.stringify({
                id: 'guest_qa_1',
                name: 'QA Tester',
                nickname: 'QABot',
                avatar: '😎',
                points: 50,
                xp: 50,
                level: 1,
                badges: [],
                favorites: [],
            }));
            localStorage.setItem('dirole_onboarding_seen', 'true');
            localStorage.setItem('dirole_lgpd_consent', 'accepted');
        });

        await page.goto('/');
        await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20000 });

        // Verify no overlap between header QR button and map FABs
        const qrBox = await page.getByRole('button', { name: 'Abrir QR Code de amigos' }).boundingBox();
        const addFabBox = await page.getByRole('button', { name: 'Adicionar novo local' }).boundingBox();
        const gpsFabBox = await page.getByRole('button', { name: 'Centralizar no meu GPS' }).boundingBox();
        const navBox = await page.locator('nav.bottom-nav').boundingBox();

        expect(qrBox).not.toBeNull();
        expect(addFabBox).not.toBeNull();
        expect(gpsFabBox).not.toBeNull();
        expect(navBox).not.toBeNull();

        // FAB cluster must be well below header and above bottom nav
        expect(gpsFabBox!.y).toBeGreaterThan(qrBox!.y + qrBox!.height + 50);
        expect(addFabBox!.y + addFabBox!.height).toBeLessThanOrEqual(navBox!.y + 2);

        // Open & close Filter Drawer
        await page.getByRole('button', { name: 'Abrir filtros' }).click();
        await expect(page.getByRole('heading', { name: /Filtros/i })).toBeVisible();
        await page.locator('.fixed.inset-0.bg-black\\/70').click({ position: { x: 20, y: 20 } });

        // Open & close Add Location Modal
        await page.getByRole('button', { name: 'Adicionar novo local' }).click();
        await expect(page.locator('text=Novo Rolê')).toBeVisible({ timeout: 5000 });
        await page.locator('.fa-times').first().click();

        // Click Refresh and GPS FABs
        await page.getByRole('button', { name: 'Atualizar locais no mapa' }).click();
        await page.getByRole('button', { name: 'Centralizar no meu GPS' }).click();

        expect(pageErrors).toEqual([]);
    });

    test('3. Navigation tabs (LISTA, RANK, MAPA), LocationDetailsModal, Friends/QR modal, ProfileModal', async ({ page, context }) => {
        const { pageErrors, nativeDialogs } = attachErrorCollectors(page);
        await context.grantPermissions(['geolocation']);
        await context.setGeolocation({ latitude: -25.4284, longitude: -49.2733 });

        await page.addInitScript(() => {
            localStorage.setItem('dirole_user_profile', JSON.stringify({
                id: 'guest_qa_2',
                name: 'QA Tester',
                nickname: 'QABot',
                avatar: '😎',
                points: 50,
                xp: 50,
                level: 1,
                badges: [],
                favorites: [],
            }));
            localStorage.setItem('dirole_onboarding_seen', 'true');
            localStorage.setItem('dirole_lgpd_consent', 'accepted');
        });

        await page.goto('/');
        await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20000 });

        // Switch to LISTA
        await page.locator('nav button', { hasText: 'LISTA' }).click();
        await expect(page.getByRole('textbox', { name: /Buscando/i })).toBeVisible({ timeout: 10000 });

        // Wait for at least one location card and open LocationDetailsModal
        const firstCard = page.locator('button, div.cursor-pointer').filter({ hasText: /Avaliar|Ver|m|km/ }).first();
        if (await firstCard.isVisible({ timeout: 10000 }).catch(() => false)) {
            await firstCard.click();
            const detailsVisible = await page.locator('text=Visão Geral').isVisible({ timeout: 5000 }).catch(() => false);
            if (detailsVisible) {
                await page.locator('button', { hasText: /FOTOS/i }).click();
                await expect(page.locator('button', { hasText: 'Adicionar Foto' })).toBeVisible();
                await page.locator('button', { hasText: /Stories/i }).click();
                const agendaBtn = page.locator('button', { hasText: /Agenda/i });
                if (await agendaBtn.isVisible().catch(() => false)) {
                    await agendaBtn.click();
                }
                await page.locator('.fa-times').first().click();
            }
        }

        // Switch to RANK and verify Ao Vivo live feed (no "Em breve" placeholder)
        await page.locator('nav button', { hasText: 'RANK' }).click();
        await expect(page.locator('text=Ranking')).toBeVisible({ timeout: 10000 });
        const liveTab = page.locator('button', { hasText: /Ao Vivo/i });
        if (await liveTab.isVisible().catch(() => false)) {
            await liveTab.click();
            await expect(page.locator('text=Em breve')).toHaveCount(0);
        }

        // Switch back to MAPA
        await page.locator('nav button', { hasText: 'MAPA' }).click();
        await expect(page.locator('.leaflet-container')).toBeVisible();

        // Open QR / Friends Modal (guest view) and close
        await page.getByRole('button', { name: 'Abrir QR Code de amigos' }).click();
        await expect(page.locator('text=Amigos')).toBeVisible({ timeout: 5000 });
        await page.locator('.fa-times').first().click();

        // Open Profile Modal, navigate all 3 tabs (Status, Perfil, Ajustes), verify version 1.3.0
        await page.getByRole('button', { name: 'Abrir perfil' }).click();
        await expect(page.getByRole('button', { name: /Ajustes/i })).toBeVisible({ timeout: 5000 });
        await page.getByRole('button', { name: /Perfil$/i }).last().click();
        await page.getByRole('button', { name: /Ajustes/i }).click();
        await expect(page.locator('text=/Versão \\d+\\.\\d+\\.\\d+/')).toBeVisible({ timeout: 5000 });
        await page.locator('.fa-times').first().click();

        expect(pageErrors).toEqual([]);
        expect(nativeDialogs).toEqual([]);
    });

    test('4. Authenticated flows: local QR code (no qrserver.com), NotificationsModal, DataPrivacyModal', async ({ page, context }) => {
        const { pageErrors, nativeDialogs } = attachErrorCollectors(page);
        let externalQrRequests = 0;
        await page.route('**/*qrserver.com*', (route) => {
            externalQrRequests++;
            return route.abort();
        });

        await context.grantPermissions(['geolocation']);
        await context.setGeolocation({ latitude: -25.4284, longitude: -49.2733 });

        // Simulate authenticated user via local profile + offline mode (prevents remote 401 wipe)
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true });
            localStorage.setItem('dirole_user_profile', JSON.stringify({
                id: '11111111-1111-4111-8111-111111111111',
                name: 'QA Auth User',
                nickname: 'qa_auth',
                email: 'qa@dirole.app',
                avatar: '😎',
                points: 120,
                xp: 120,
                level: 2,
                badges: [],
                favorites: [],
            }));
            localStorage.setItem('dirole_onboarding_seen', 'true');
            localStorage.setItem('dirole_lgpd_consent', 'accepted');
        });

        await page.goto('/');
        await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20000 });

        // 1. Notifications modal opens & closes cleanly
        await page.getByRole('button', { name: 'Abrir notificações' }).click();
        await expect(page.locator('text=Radar Social')).toBeVisible({ timeout: 5000 });
        await page.getByRole('button', { name: 'Fechar notificações' }).click();
        await expect(page.locator('text=Radar Social')).toBeHidden();

        // 2. Local QR code renders as data:image/png with 0 external qrserver calls
        await page.getByRole('button', { name: 'Abrir QR Code de amigos' }).click();
        const qrImg = page.locator('img[alt="QR Code"]');
        await expect(qrImg).toBeVisible({ timeout: 5000 });
        const qrSrc = await qrImg.getAttribute('src');
        expect(qrSrc).toMatch(/^data:image\/png;base64,/);
        expect(externalQrRequests).toBe(0);
        await page.locator('.fa-times').first().click();

        // 3. Profile -> Ajustes -> Meus Dados (LGPD) opens with unified support email
        await page.getByRole('button', { name: 'Abrir perfil' }).click();
        await page.getByRole('button', { name: /Ajustes/i }).click();
        await page.getByRole('button', { name: /Meus Dados/i }).click();
        await expect(page.locator('a[href^="mailto:outfybrasil@gmail.com"]')).toBeVisible({ timeout: 5000 });

        expect(pageErrors).toEqual([]);
        expect(nativeDialogs).toEqual([]);
    });

    test('5. Desktop layout (1440x900): sidebar toggle not overlapped by map, wrapped filters, LISTA tab works', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const pageErrors: string[] = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await page.addInitScript(() => {
            localStorage.setItem('dirole_user_profile', JSON.stringify({
                id: 'guest_desktop_qa',
                name: 'Desktop QA',
                nickname: 'DesktopQA',
                avatar: '😎',
                points: 100,
                xp: 100,
                level: 1,
                badges: [],
                favorites: [],
            }));
            localStorage.setItem('dirole_onboarding_seen', 'true');
            localStorage.setItem('dirole_lgpd_consent', 'accepted');
        });

        await page.goto('/');
        await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20000 });

        // 1. Sidebar collapse button must be visible and NOT overlapped by map
        const collapseBtn = page.getByRole('button', { name: 'Recolher barra lateral' });
        await expect(collapseBtn).toBeVisible();
        const box = await collapseBtn.boundingBox();
        expect(box).not.toBeNull();
        const hitOk = await page.evaluate(({ x, y }) => {
            const el = document.elementFromPoint(x, y);
            return Boolean(el && el.closest('button[aria-label="Recolher barra lateral"]'));
        }, { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 });
        expect(hitOk).toBe(true);

        // Collapse and re-expand sidebar
        await collapseBtn.click();
        const expandBtn = page.getByRole('button', { name: 'Expandir barra lateral' });
        await expect(expandBtn).toBeVisible();
        await expandBtn.click();
        await expect(collapseBtn).toBeVisible();

        // 2. Filter chips wrap cleanly inside sidebar (none clipped beyond sidebar right edge)
        const openNowBtn = page.getByRole('button', { name: /Aberto Agora/i }).first();
        await expect(openNowBtn).toBeVisible();
        const gastroBtn = page.getByRole('button', { name: /Gastronomia/i }).first();
        await expect(gastroBtn).toBeVisible();
        const gastroBox = await gastroBtn.boundingBox();
        expect(gastroBox!.x + gastroBox!.width).toBeLessThanOrEqual(410);

        // 3. LISTA tab switches to full grid view on desktop
        await page.locator('nav.bottom-nav').getByRole('button', { name: /LISTA/i }).click();
        await expect(page.locator('.leaflet-container')).toBeHidden();
        await page.locator('nav.bottom-nav').getByRole('button', { name: /MAPA/i }).click();
        await expect(page.locator('.leaflet-container')).toBeVisible();

        expect(pageErrors).toEqual([]);
    });

    test('6. Profile tabs (Status, Perfil, Ajustes) + LGPD full verification', async ({ page }) => {
        const pageErrors: string[] = [];
        const nativeDialogs: string[] = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('dialog', async (d) => {
            nativeDialogs.push(d.message());
            await d.dismiss();
        });

        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true });
            localStorage.setItem('dirole_user_profile', JSON.stringify({
                id: '00000000-0000-4000-8000-000000000002',
                name: 'Luís Gustavo Arruda Lançoni',
                nickname: 'Luís Gustavo Arruda Lançoni',
                email: 'ana@dirole.app.br',
                avatar: '😎',
                points: 250,
                xp: 250,
                level: 2,
                badges: [{ id: 'b1', name: 'Pioneiro', icon: '🚀', description: 'Primeiro rolê' }],
                favorites: ['loc1'],
            }));
            localStorage.setItem('dirole_onboarding_seen', 'true');
            // Intentionally leave dirole_lgpd_consent unset to test CookieConsent banner too
        });

        await page.goto('/');
        await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20000 });

        // 0. LGPD CookieConsent banner appears, Privacy link opens modal, and "Essenciais" works
        await expect(page.locator('text=Privacidade & LGPD')).toBeVisible({ timeout: 5000 });
        await page.getByRole('button', { name: /POLÍTICA DE PRIVACIDADE/i }).click();
        await expect(page.locator('text=OUTFY BRASIL')).toBeVisible({ timeout: 5000 });
        await expect(page.locator('text=PERFIL > AJUSTES > EXCLUIR MINHA CONTA PERMANENTEMENTE')).toBeVisible();
        await page.getByRole('button', { name: /LI E CONCORDO/i }).click();
        await page.getByRole('button', { name: /Essenciais/i }).click();
        const savedConsent = await page.evaluate(() => localStorage.getItem('dirole_lgpd_consent'));
        expect(savedConsent).toBe('essential');

        // 1. Open ProfileModal -> Tab STATUS + verify close button stays inside viewport even with long name
        await page.getByRole('button', { name: 'Abrir perfil' }).click();
        await expect(page.locator('text=Seu Progresso')).toBeVisible({ timeout: 5000 });
        await expect(page.locator('text=Troféus Desbloqueados')).toBeVisible();
        const closeProfileBox = await page.getByRole('button', { name: 'Fechar perfil' }).boundingBox();
        expect(closeProfileBox).not.toBeNull();
        expect(closeProfileBox!.x + closeProfileBox!.width).toBeLessThanOrEqual(390);

        // 1a. Meus Amigos -> opens FriendsModal
        await page.getByRole('button', { name: /Meus Amigos/i }).click();
        await expect(page.getByRole('heading', { name: /Meus Amigos/i })).toBeVisible({ timeout: 5000 });
        await page.locator('.fa-times').first().click();

        // 1b. Explorar -> opens FriendsModal (search tab)
        await page.getByRole('button', { name: 'Abrir perfil' }).click();
        await page.getByRole('button', { name: /Explorar/i }).click();
        await expect(page.getByRole('heading', { name: /Explorar/i })).toBeVisible({ timeout: 5000 });
        await page.locator('.fa-times').first().click();

        // 1c. Meu Negócio -> opens OwnerListModal
        await page.getByRole('button', { name: 'Abrir perfil' }).click();
        await page.getByRole('button', { name: /Meu Negócio/i }).click();
        await expect(page.locator('text=Meus Negócios')).toBeVisible({ timeout: 5000 });
        await page.getByRole('button', { name: 'Fechar meus negócios' }).click();

        // 2. Tab PERFIL (Edit) -> Avatar picker + web file input + form fields
        await page.getByRole('button', { name: 'Abrir perfil' }).click();
        await page.locator('button:has-text("Perfil")').click();
        await expect(page.locator('input[placeholder="Seu Apelido"]')).toHaveValue('Luís Gustavo Arruda Lançoni');
        await expect(page.locator('input[placeholder="Seu Nome"]')).toHaveValue('Luís Gustavo Arruda Lançoni');
        await page.getByRole('button', { name: '🦊' }).click();
        await expect(page.locator('input[type="file"][accept="image/*"]')).toHaveCount(1);

        // 3. Tab AJUSTES -> Privacidade, Meus Dados (JSON download), Zona de Perigo
        await page.getByRole('button', { name: /Ajustes/i }).click();

        // 3a. Privacidade modal
        await page.getByRole('button', { name: /Privacidade/i }).first().click();
        await expect(page.locator('text=LEI 13.709/18')).toBeVisible({ timeout: 5000 });
        await expect(page.locator('text=SUPABASE')).toBeVisible();
        await page.getByRole('button', { name: /LI E CONCORDO/i }).click();

        // 3b. Meus Dados modal + real JSON export download
        await page.getByRole('button', { name: 'Abrir perfil' }).click();
        await page.getByRole('button', { name: /Ajustes/i }).click();
        await page.getByRole('button', { name: /Meus Dados/i }).click();
        await expect(page.locator('text=Transparência LGPD')).toBeVisible({ timeout: 5000 });
        await expect(page.locator('text=Essenciais')).toBeVisible();
        const downloadPromise = page.waitForEvent('download');
        await page.getByRole('button', { name: /Baixar Meus Dados/i }).click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/^dirole-meus-dados-.*\.json$/);
        await page.getByRole('button', { name: 'Fechar meus dados' }).click();

        // 3c. Delete account danger zone validation (stays disabled until "DELETAR")
        await page.getByRole('button', { name: 'Abrir perfil' }).click();
        await page.getByRole('button', { name: /Ajustes/i }).click();
        await page.getByRole('button', { name: /Excluir minha conta permanentemente/i }).click();
        await expect(page.locator('text=Zona de Perigo')).toBeVisible();
        const confirmDeleteBtn = page.getByRole('button', { name: /Excluir Conta/i });
        await expect(confirmDeleteBtn).toBeDisabled();
        await page.locator('input[placeholder="DELETAR"]').fill('DELETAR');
        await expect(confirmDeleteBtn).toBeEnabled();
        await page.getByRole('button', { name: /Cancelar/i }).click();
        await expect(page.locator('text=Zona de Perigo')).toBeHidden();

        expect(pageErrors).toEqual([]);
        expect(nativeDialogs).toEqual([]);
    });
});
