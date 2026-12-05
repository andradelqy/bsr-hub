# Pendências finais de privacidade — decisão do responsável pelo serviço

A página site/privacidade.html foi criada e publicada no bundle do frontend, e a coleta automática de telemetria passou a ser opt-in. Isto melhora a transparência técnica, mas não substitui as informações que só a organização pode confirmar.

Antes de declarar a política juridicamente final ou liberar o serviço ao público, o responsável pelo BSR deve preencher e aprovar:

## 1. Identificação do controlador
- Razão social ou nome completo da pessoa/entidade que efetivamente decide as finalidades e os meios do tratamento.
- CNPJ/CPF e endereço de contato, conforme aplicável.
- Confirmação de quem responde formalmente pelos pedidos de titulares e pela comunicação de incidentes.

Não inferir a identidade jurídica a partir do nome da marca, domínio ou nome de usuário do GitHub.

## 2. Canal de privacidade
- Confirmar se o Discord oficial será um canal válido para receber solicitações privadas.
- Definir um endereço dedicado de privacidade ou formulário privado com acesso restrito, responsável, prazo de primeira resposta e processo de verificação de identidade.
- Não solicitar senha Steam, senha do Back4App, tokens de sessão ou chaves de API para confirmar identidade.

## 3. Tabela de retenção
A organização deve aprovar prazos por categoria, por exemplo:
- logs de aplicação e segurança;
- telemetria e replays não vinculados a protestos;
- evidências associadas a protestos e decisões esportivas;
- perfis, ratings e resultados oficiais;
- cópias de backup e registros de auditoria.

Para cada categoria, documentar prazo máximo, evento que inicia a contagem, regra de eliminação/anonimização, exceções legais e responsável pela execução. Não atribuir prazos arbitrários sem validar necessidades esportivas, legais e operacionais.

## 4. Operadores e transferências internacionais
- Confirmar os produtos/planos e regiões de hospedagem ativos em Steam, Back4App/Parse, Netlify e GitHub.
- Revisar contratos, termos de processamento e mecanismos aplicáveis para transferências internacionais.
- Validar quem tem acesso administrativo aos replays e como esse acesso é auditado.

## 5. Aprovação e evidência
- Registrar a versão da política aprovada, data, responsável e canal público.
- Testar um pedido de acesso, correção e exclusão com uma conta de teste.
- Definir a resposta para evidências vinculadas a protestos ainda em análise.
- Só então retirar a observação de pendências da página pública e do checklist de lançamento.

## Status técnico
- Política pública criada: sim.
- Opção de telemetria sem consentimento: sim.
- Preferência pode ser alterada no menu BSR: sim.
- Desativação restaura as chaves INI que o Hub alterou quando há snapshot de backup: sim.
- Replays/telemetria históricos não são automaticamente reenviados após novo opt-in: sim, o uploader ignora arquivos anteriores ao novo consentimento.
- Exclusão automática remota de dados existentes: não implementada nesta revisão.
- Identidade jurídica formal e prazos máximos de retenção: aguardam confirmação do responsável.

Este documento não declara que a revisão jurídica está concluída.
