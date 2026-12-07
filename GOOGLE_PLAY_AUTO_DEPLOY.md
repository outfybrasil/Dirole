# Publicação Automática no Google Play Console (GitHub Actions)

Este projeto já está configurado com o workflow `.github/workflows/android-release.yml` para gerar, assinar e enviar o `.aab` automaticamente para o Google Play Console via **Google Play Developer API**.

---

## Passo 1 — Criar a Service Account no Google Cloud / Play Console (1 única vez)

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/) e selecione (ou crie) o projeto do Dirole.
2. Em **APIs e Serviços → Biblioteca**, ative a **Google Play Android Developer API**.
3. Em **IAM e Administrador → Contas de serviço**, clique em **Criar conta de serviço** (ex.: `dirole-play-deployer`).
4. Abra a conta criada → aba **Chaves** → **Adicionar chave → Criar nova chave → JSON**. Um arquivo `.json` será baixado.
5. No **Google Play Console**, vá em **Usuários e permissões → Convidar novos usuários**:
   - Cole o e-mail da Service Account (`...@...iam.gserviceaccount.com`).
   - Em **Permissões do app**, selecione o **Dirole** e marque **Versões** (Criar, editar e publicar versões).
   - Salve.

> **Importante:** O **primeiro `.aab`** do app precisa ser enviado manualmente 1 vez no Play Console para o Google liberar o envio via API nas próximas versões.

---

## Passo 2 — Gerar a chave de assinatura Android (`.jks`) (se ainda não tiver)

No terminal (com Java/keytool instalado):

```powershell
keytool -genkey -v -keystore dirole-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias dirole
```

Converta o `.jks` para Base64 (para colar no GitHub Secrets):

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("dirole-release.jks")) | Set-Clipboard
```

*(Guarde o arquivo `dirole-release.jks` em local seguro — nunca commite no Git!)*

---

## Passo 3 — Cadastrar os Secrets no GitHub

No repositório do GitHub, vá em **Settings → Secrets and variables → Actions → New repository secret** e crie:

| Secret | Valor |
| --- | --- |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Conteúdo inteiro do arquivo `.json` da Service Account |
| `ANDROID_KEYSTORE_BASE64` | Base64 gerado do seu `dirole-release.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | Senha do keystore `.jks` |
| `ANDROID_KEY_ALIAS` | Alias da chave (ex.: `dirole`) |
| `ANDROID_KEY_PASSWORD` | Senha da chave |
| `VITE_SUPABASE_URL` | `https://tujsdcjvkjkoiyiqczkc.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Sua `anon public key` do Supabase |
| `VITE_APP_URL` | Domínio de produção (ex.: `https://dirole.app.br`) |

---

## Passo 4 — Como publicar novas versões

1. Atualize as notas da versão em `distribution/whatsnew/whatsnew-pt-BR`.
2. Escolha uma das duas formas:
   - **Automático por tag:**
     ```powershell
     git tag v1.3.1
     git push origin v1.3.1
     ```
     *(Publica automaticamente na faixa `internal` para você testar antes de promover).*
   - **Manual pelo GitHub:** vá na aba **Actions → Android Release (Google Play) → Run workflow**, escolha a faixa (`internal`, `alpha`, `beta` ou `production`) e clique em **Run workflow**.
