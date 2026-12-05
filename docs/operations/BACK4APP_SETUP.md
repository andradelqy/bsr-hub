# Publicação segura do BSR Hub

O frontend e o launcher usam o aplicativo Back4App configurado em `site/config.js`. O App ID e as chaves de cliente identificam a aplicação, mas **não são segredos nem substituem permissões**. Chamadas REST diretas usam `CLIENT_KEY` (`X-Parse-Client-Key`); `JAVASCRIPT_KEY` fica reservada ao Parse JavaScript SDK. Nunca distribua `REST_API_KEY` nem `MASTER_KEY`. A proteção efetiva está no Cloud Code, nas sessões Parse, nas roles e nas CLPs.

## 1. Configure as chaves do cliente

Em **App Settings > Security & Keys**, obtenha o App ID e a JavaScript Key e gere/ative uma **Client Key**. Preencha `APP_ID`, `CLIENT_KEY`, `JAVASCRIPT_KEY` e `BASE_URL` em `site/config.js`. As chamadas REST do launcher e do uploader usam `X-Parse-Client-Key`; a JavaScript Key não é usada como cabeçalho REST. Nunca coloque a REST API Key nem a Master Key em arquivos distribuídos. Não envie valores de chave pelo chat.

## 2. Publique o Cloud Code primeiro

Execute `node scripts/stage-cloud-upload.cjs`. No painel Back4App, envie os seis arquivos JavaScript de `deploy/cloud-code/current` juntos: `main.js`, `bsr-secure-v14.js`, `rating-engine.js`, `rating-policy.js`, `rating-publication.js` e `rating-calibration.js`. Após o deploy, execute uma vez o Cloud Job `initializeRatingPublication`, sem execuções simultâneas. O código-fonte do launcher nesta linha de preparação está em 1.6.27; não distribua essa versão antes da conclusão do workflow de release e da validação do instalador assinado. Consulte [RATINGS_3_1_RELEASE.md](RATINGS_3_1_RELEASE.md) para regras, recuperação, compatibilidade e limitações.

Esse código é compatível com Parse Server 7/Node 18: usa `fetch` para validar a resposta OpenID diretamente na Steam e não depende mais de `Parse.Cloud.httpRequest`.

**Notificações:** este mesmo deploy registra avisos únicos ao criar registros em `Races` e `Championships` e ao confirmar uma inscrição em `reserveRaceCar`. Os avisos de inscrição são direcionados ao SteamID do piloto; os demais são públicos para os pilotos autorizados. A leitura é individual por SteamID (`readBy`), e `eventKey` evita gerar o mesmo evento duas vezes. As funções `getNotifications`, `markNotificationsRead`, `getNotificationPreferences` e `saveNotificationPreferences` fazem parte do pacote e precisam ser publicadas junto com o restante do Cloud Code. No desktop, a fila local, preferências de máquina e IDs já entregues ficam em `userData/notifications-state.json`; as preferências de categoria ficam associadas à conta Parse.

Em **Server Settings > Config Vars** ou Parse Config, defina:

- `STEAM_API_KEY`: Web API Key da Steam, usada somente pelo servidor para obter nome e avatar;
- `STEAM_ALLOWED_CALLBACKS` (opcional): lista separada por vírgulas de callbacks HTTPS adicionais autorizados, com protocolo, host e caminho exatos. O callback oficial `https://brasilsimracing.com/steam_callback.html` permanece permitido; o callback Netlify `https://bsrracing2.netlify.app/steam_callback.html` é mantido temporariamente como legado durante a transição. O desktop continua restrito a loopback.

O callback desktop usa temporariamente `http://127.0.0.1:<porta>/steam/callback`. Somente loopback é aceito.

## 3. Configure o administrador

1. Em **Database > User**, crie ou use um `_User` real.
2. Em **Database > Role**, crie uma role com o nome exato `admin`.
3. Adicione o usuário na relação `users` dessa role.
4. Aposente a classe antiga `AdminUsers`; senha administrativa não deve existir em classes comuns.
5. No launcher, abra **Admin**, entre com esse `_User` e aguarde a confirmação da role por `verifyAdminSession`. Se já houver uma sessão Steam, o launcher a preserva e restaura ao sair do modo administrativo. O endereço legado `site/admin.html` apenas redireciona para essa central integrada.
6. Para uma experiência de conta única, localize o `_User` criado pelo login Steam (nome de usuário `steam:<SteamID64>`) e adicione esse mesmo usuário à relação `users` da role `admin`. Nesse caso a central administrativa abre automaticamente após o login Steam, sem pedir uma segunda credencial.
7. Nas configurações do Parse Server, mantenha sessões revogáveis habilitadas e configure duração compatível com 30 dias (`sessionLength: 2592000`).

## 4. Aplique as CLPs após publicar o Cloud Code

Teste primeiro as funções abaixo no console do Back4App. Em seguida remova leitura/escrita pública direta das classes sensíveis.

| Classe | Leitura direta | Escrita direta |
|---|---|---|
| `Races`, `Championships`, `Categories`, `Dependencies` | pública quando necessário | somente role `admin`/Cloud Code |
| `Driver` | somente role `admin`/Cloud Code | somente role `admin`/Cloud Code |
| `CarReservations` | somente role `admin`/Cloud Code | somente role `admin`/Cloud Code |
| `RaceResult`, `ChampionshipStandings` | somente role `admin`/Cloud Code | somente role `admin`/Cloud Code |
| `RatingLedger` | somente role `admin`/Cloud Code | somente Cloud Code; registros imutáveis |
| `Notifications` | somente role `admin`/Cloud Code | somente role `admin`/Cloud Code |
| `Reports`, `AuditLog`, `AuthChallenge`, `RaceImports`, `ContentPackage`, `RaceConnection`, `ServerProfile`, `HubAccessPolicy`, `HubAccessGrant`, `TelemetryEvidence` | somente role `admin`/Cloud Code | somente role `admin`/Cloud Code |
| `_User`, `_Role`, `_Session` | sem consulta pública | sem criação/alteração pública |

O próprio `cloud/main.js` também possui gatilhos que bloqueiam consultas e mutações diretas. O launcher lê apenas DTOs sanitizados por Cloud Functions; SteamID, ponteiros de usuário, denúncias e logs não ficam mais publicamente enumeráveis.

As credenciais da conexão única ficam exclusivamente no registro `assetto-corsa-primary` de `ServerProfile`, protegido por role e pelos gatilhos. `RaceConnection` guarda somente o carro solicitado por corrida. A classe pública `Races` guarda apenas os slugs dos requisitos, nunca a senha do servidor.

Na primeira alteração de requisitos após o deploy, se `ServerProfile` ainda não existir, o Cloud Code migra automaticamente a configuração de servidor mais recente encontrada em `RaceConnection` e registra a operação em `AuditLog`.

Funções públicas/sanitizadas usadas pelo launcher:

- `getHubAccessStatus`
- `getPublicDrivers`
- `getPublicStandings`
- `getRaceResults`
- `getRaceReservations`
- `getNotifications`

Funções autenticadas:

- `getCurrentDriver`
- `getMyDriverResults`
- `reserveRaceCar`
- `cancelRaceReservation`
- `registerRaceTelemetryEvidence`
- `getMyTelemetryEvidenceSessions`
- `submitRaceReport` (aceita opcionalmente `evidenceSessionId` para anexar o replay ao protesto)

Funções exclusivas da role `admin` para o processador integrado de resultados:

- `getRaceProcessorContext`
- `previewRaceImport`
- `commitRaceImport`
- `migrateRatingsV3` (`migrateRatingsV2` permanece como alias temporário)

O job `migrateRatingsV3Job` oferece a mesma inicialização pelo painel **Cloud Code → Jobs** sem exigir credenciais de uma conta administrativa do launcher. O job v2 permanece como alias temporário. Cloud Jobs são restritos ao dashboard/Master Key e a execução fica registrada em `AuditLog`.

Funções exclusivas da role `admin` para conteúdo e servidor:

- `getHubAccessAdminContext`
- `setHubAccessMode`
- `setHubAccessGrant`
- `getContentAdminContext`
- `upsertContentPackage`
- `setContentServerProfile`
- `setRaceContentConfig`

O cliente apenas interpreta os arquivos e permite a revisão. BSR Rating, Safety Rating, confiabilidade, licenças, pontos, resultados, reservas e auditoria são recalculados e gravados pelo Cloud Code com Master Key. A chave determinística `raceId:sessionType` impede a publicação duplicada da mesma sessão. Cada alteração também recebe a versão do algoritmo e um registro imutável em `RatingLedger`.

## 5. Publique o frontend coordenadamente

Execute `npm run build:web` e publique apenas o conteúdo de `web-dist`. O arquivo `netlify.toml` já configura esse diretório e o `_headers` adiciona CSP e outros cabeçalhos de proteção.

O deploy precisa incluir `site/login.html` e `site/steam_callback.html`; ambos estavam ausentes na versão online anterior. Publique Cloud Code e frontend na mesma janela de manutenção para não deixar o login em estado intermediário.

## 6. Validação pós-deploy

1. Abra `https://brasilsimracing.com/login.html` (ou o domínio Netlify atual `https://bsrracing2.netlify.app/login.html`) e confirme o login Steam.
2. Feche e reabra o navegador/app: a sessão deve continuar válida até o logout, a expiração ou a revogação no Back4App.
3. Confirme que uma chamada REST pública direta a `Driver`, `CarReservations`, `Reports` e `AuditLog` retorna acesso negado.
4. Confirme que corridas, classificação e resultados continuam visíveis pelo launcher.
5. Entre no admin com um usuário comum: o acesso deve ser negado. Entre com membro da role `admin`: o painel deve abrir.
6. Revogue a sessão em `_Session` e confirme que a próxima chamada leva o usuário novamente ao login.

Nunca coloque a Master Key, a Steam Web API Key ou credenciais administrativas em `site/config.js`, HTML, Electron renderer ou qualquer arquivo distribuído.


## 3. Biblioteca de setups compartilhados

O Cloud Code desta versão também inclui a biblioteca \`SharedSetup\`. A classe é criada automaticamente pelo Parse no primeiro setup publicado; não crie registros por REST nem libere escrita pública na CLP. As operações devem passar pelas funções Cloud e usar sessão Parse autenticada:

- \`findSharedSetupDuplicate\`: verifica duplicidade por carro, pista e hash SHA-256;
- \`registerSharedSetup\`: valida proprietário, metadados, URL de Parse Files, tamanho, hash e estrutura INI antes de publicar;
- \`getSharedSetups\`: lista apenas registros ativos/aprovados e permite filtros \`carId\` e \`trackId\`;
- \`recordSharedSetupDownload\`: registra a instalação/transferência concluída.

O arquivo é enviado para Parse Files por HTTPS e a classe \`SharedSetup\` guarda título, observações, carro, pista, autor Steam, data, URL, tamanho, SHA-256 e contador de downloads. O ACL é individual para o proprietário e para a role administrativa; as funções Cloud usam Master Key no servidor após validar a sessão do piloto. Mantenha o \`beforeFind\`, \`beforeSave\` e \`beforeDelete\` de \`SharedSetup\` restritos à role admin.

No launcher Windows, os setups locais são lidos em \`Documentos\\Assetto Corsa\\setups\\<carro>\\<pista>\\*.ini\` (incluindo uma subpasta de layout). O cliente permite publicar somente arquivos \`.ini\` de até 2 MB com estrutura de seções e atribuições válida. Na instalação, o arquivo é baixado apenas de \`parsefiles.back4app.com\`, validado por tamanho e SHA-256 e gravado como uma nova cópia; nomes existentes recebem sufixo incremental e nunca são sobrescritos. O computador precisa ter o carro e a pista instalados no Assetto Corsa.

Publique o Cloud Code atualizado antes de disponibilizar o cliente 1.6.27. Valide com duas contas Steam distintas: a primeira publica um setup, a segunda filtra por carro/pista e instala uma cópia, e a primeira tenta publicar novamente o mesmo hash para confirmar a deduplicação. A nova funcionalidade está no código-fonte local até o upload do Cloud Code e a distribuição da versão desktop.
