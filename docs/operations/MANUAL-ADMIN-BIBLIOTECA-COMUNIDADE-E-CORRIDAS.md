# Manual do Administrador
## Biblioteca da Comunidade e conteúdos obrigatórios por corrida

**BSR Racing Hub · Guia operacional para administradores**

Este manual explica como cadastrar um pacote na Biblioteca BSR, publicá-lo para os pilotos e vinculá-lo aos requisitos de uma corrida. Os nomes dos campos e botões abaixo correspondem à implementação atual do Hub.

---

## 1. Entenda como o sistema funciona

Há duas etapas diferentes:

1. **Cadastrar e publicar o pacote na Biblioteca BSR.** Isso disponibiliza o conteúdo no catálogo para os pilotos.
2. **Vincular o pacote a uma corrida.** Isso define que aquele conteúdo será exigido para participar daquela sessão.

Publicar um pacote na biblioteca **não o torna automaticamente obrigatório em todas as corridas**. A associação é feita separadamente, na aba **Corridas**, dentro da área administrativa da Biblioteca BSR.

O catálogo aceita estes tipos de conteúdo:

- **Carro**
- **Pista**
- **Skin**
- **Aplicativo**
- **Extensão**
- **Showroom**

Um pacote pode ser identificado como **Conteúdo da comunidade**. Essa marcação informa aos pilotos que o conteúdo foi enviado pela comunidade e aprovado pela BSR; ela não substitui a análise nem a aprovação administrativa.

## 2. Antes de começar: prepare o conteúdo

Antes de abrir o assistente, deixe separados:

- O arquivo do conteúdo em formato **ZIP**.
- Um endereço **HTTPS direto** para baixar esse mesmo ZIP.
- Nome e versão que serão apresentados aos pilotos.
- Nome do autor ou criador.
- Tipo correto do conteúdo.
- Uma descrição curta e clara.
- Uma imagem de capa, se houver, em endereço HTTPS.
- A identificação técnica do conteúdo, quando aplicável.
- A lista de outros pacotes dos quais ele depende.

### 2.1 O ZIP e o endereço de download têm funções diferentes

O botão **Selecionar e analisar arquivo** abre o seletor do launcher desktop para examinar um ZIP local. A análise calcula informações técnicas, como hash SHA-256, tamanho, quantidade de arquivos e possíveis identificadores de instalação.

Já o campo **URL HTTPS direta do ZIP** é o endereço de onde o launcher dos pilotos vai baixar o pacote. Portanto, não basta selecionar o ZIP que está no seu computador: também é necessário informar um endereço de download válido para os demais usuários.

Use um link que entregue o arquivo ZIP diretamente, sem exigir login, cookies ou uma etapa intermediária de confirmação. Antes de publicar, teste o link em uma janela anônima ou em outro computador. Confirme que o arquivo baixado é o mesmo que foi analisado.

**Importante:** não altere o ZIP depois da análise. Se trocar o arquivo, faça a análise novamente e atualize hash, tamanho e URL para que todos apontem para a mesma versão.

## 3. Como acessar a administração da biblioteca

1. Abra o **BSR Racing Hub** com uma conta que tenha permissão administrativa.
2. Entre na área **Conteúdo** pelo menu principal.
3. Aguarde o catálogo carregar.
4. Na área administrativa, localize o painel **Central de Conteúdo — Publicação e requisitos**.

Se o painel administrativo não aparecer, confirme se entrou com uma conta cuja permissão administrativa foi validada. Usuários comuns conseguem consultar a biblioteca, mas não recebem os controles de publicação e configuração.

No painel administrativo existem três abas:

- **Biblioteca:** cadastrar, pesquisar e editar pacotes.
- **Corridas:** escolher uma corrida e definir seus conteúdos obrigatórios.
- **Servidor:** configurar a conexão principal do servidor BSR.

## 4. Cadastrar um novo conteúdo na biblioteca

Na aba **Biblioteca**, clique em **+ Adicionar conteúdo**. O assistente de publicação tem quatro etapas.

### Etapa 1 — Arquivo

1. Clique em **Selecionar e analisar arquivo**.
2. Escolha o ZIP correto no computador em que o launcher desktop está aberto.
3. Aguarde a análise de estrutura e segurança.
4. Confira o nome do arquivo, o tamanho, a quantidade de arquivos e os avisos apresentados.
5. Se a análise indicar que a estrutura precisa de revisão, não ignore os avisos: confira o pacote antes de continuar.

A análise pode preencher automaticamente dados técnicos, incluindo nome sugerido, tipo, identificador de destino, hash SHA-256, tamanho e caminho interno.

Se você não tiver um ZIP para analisar pelo launcher, existe a opção **Preencher dados manualmente**. Nesse caso, será necessário informar corretamente os dados técnicos exigidos nas etapas seguintes. Não invente hash, tamanho ou identificador: obtenha esses valores do arquivo real.

### Etapa 2 — Informações

Revise os campos que identificam o pacote:

| Campo | O que preencher |
|---|---|
| **Nome do conteúdo** | Nome claro que o piloto reconhecerá no catálogo. |
| **Versão** | Versão publicada, por exemplo, `1.0.0`. Atualize quando houver uma nova versão do pacote. |
| **Tipo** | Escolha Carro, Pista, Skin, Aplicativo, Extensão ou Showroom. |
| **Autor** | Criador do conteúdo ou responsável pela publicação. |
| **Imagem de capa HTTPS** | Link HTTPS da imagem que aparecerá no catálogo. |
| **Descrição** | Explique o que é o conteúdo e, se necessário, para que serve. |
| **Conteúdo da comunidade** | Marque quando o pacote tiver sido enviado pela comunidade e estiver sendo publicado como conteúdo comunitário aprovado pela BSR. |

Confira especialmente o **Tipo**. Um carro cadastrado como pista, por exemplo, pode não ser reconhecido corretamente na configuração de uma corrida.

### Etapa 3 — Download e disponibilidade

1. No campo **URL HTTPS direta do ZIP**, cole o endereço direto do arquivo que os pilotos baixarão.
2. Em **Status**, escolha uma das opções:
   - **Salvar como rascunho:** guarda o cadastro, mas não publica para os pilotos.
   - **Publicar para os pilotos:** deixa o pacote aprovado e habilitado no catálogo.
   - **Aprovado, mas indisponível:** mantém a aprovação, mas pausa a disponibilidade do pacote.
3. Em **Dependências**, marque os pacotes que precisam estar instalados para que este conteúdo funcione.
4. Se necessário, abra **Configurações avançadas** e confira os campos técnicos.

#### O que significam os campos avançados?

- **Slug:** identificador único do pacote no catálogo. É gerado a partir do nome, mas pode ser ajustado. Use letras, números, ponto, hífen ou sublinhado; não use espaços ou acentos.
- **ID de destino:** identificador técnico usado para reconhecer o conteúdo no Assetto Corsa. É especialmente importante para carros e pistas.
- **SHA-256:** impressão digital do arquivo ZIP. Deve corresponder exatamente ao arquivo disponibilizado no link.
- **Tamanho em bytes:** tamanho exato do ZIP em bytes, não em MB.
- **Caminho interno:** caminho da pasta ou do conteúdo dentro do ZIP, quando aplicável.

**Dependências:** marque apenas os pacotes realmente necessários. O Hub resolve a ordem de dependências automaticamente para que os pacotes necessários sejam tratados antes do pacote que depende deles. Uma dependência ausente ou circular impede a resolução correta.

### Etapa 4 — Revisão

1. Confira o nome, tipo e versão.
2. Confira o arquivo e o tamanho.
3. Confira o status de publicação.
4. Confira a quantidade de dependências.
5. Se algo estiver incorreto, volte à etapa correspondente e corrija.
6. Quando tudo estiver certo, clique em **Salvar conteúdo**.

O Hub exibirá uma confirmação. Se você escolheu **Publicar para os pilotos**, o pacote ficará disponível no catálogo. Se escolheu rascunho ou pausado, ele continuará na lista administrativa, mas não ficará disponível para seleção como requisito de corrida.

### 4.1 Como editar um conteúdo existente

1. Na aba **Biblioteca**, localize o pacote na lista.
2. Use o campo de busca se necessário.
3. Clique em **Editar →** na linha do pacote.
4. Revise os dados carregados no assistente.
5. Avance pelas etapas, faça as alterações e confira a revisão.
6. Clique em **Salvar conteúdo**.

A lista mostra o estado do pacote:

- **Publicado:** aprovado e habilitado.
- **Pausado:** aprovado, mas desabilitado.
- **Rascunho:** ainda não aprovado para publicação.

Ao atualizar o ZIP, trate a atualização como uma nova versão: revise o número da versão, URL, hash e tamanho. Não mantenha metadados antigos apontando para um arquivo novo.

## 5. Configurar o servidor principal BSR

A configuração de requisitos por corrida depende de um **Servidor principal BSR** configurado.

1. Dentro da Biblioteca BSR, abra a aba **Servidor**.
2. Em **Domínio ou IP**, informe o endereço do servidor Assetto Corsa.
3. Em **Porta do servidor**, informe a porta de conexão do servidor.
4. Em **Porta HTTP**, informe a porta HTTP do servidor.
5. Em **Senha**, informe a senha do servidor, se houver.
6. Clique em **Salvar servidor principal**.
7. Aguarde a confirmação e confira se o painel mostra **CONFIGURADO**.

Os valores iniciais exibidos pelo formulário são apenas valores sugeridos pelo sistema; confirme os dados reais com a equipe responsável pela hospedagem. Não compartilhe a senha em descrições, mensagens públicas ou no catálogo: ela é tratada como credencial privada do perfil do servidor.

A conexão principal é compartilhada pelas corridas. O carro utilizado pelo piloto continua sendo definido separadamente em cada evento.

## 6. Vincular conteúdos a uma corrida

Depois que os pacotes estiverem publicados e o servidor principal estiver configurado:

1. Volte ao painel **Central de Conteúdo — Publicação e requisitos**.
2. Abra a aba **Corridas**.
3. Na seção **Requisitos de participação**, abra o campo **Corrida**.
4. Selecione a corrida correta. Confira o título e a pista exibidos na opção.
5. No campo **Carro usado pelo piloto**, confira o identificador sugerido pelo Hub. Se necessário, corrija usando o ID de destino do pacote de carro correspondente.
6. Em **Conteúdos obrigatórios**, marque os pacotes que o piloto deverá ter para participar.
7. Use a busca **Buscar pacote** para localizar um item quando a lista for grande.
8. Confira o diagnóstico exibido na área de prontidão.
9. Clique em **Salvar requisitos da corrida**.
10. Aguarde a confirmação **Requisitos salvos**.

### 6.1 O que deve ser marcado?

Para uma corrida normal de Assetto Corsa, confira pelo menos:

- **Pista:** marque o pacote da pista exata usada no servidor.
- **Carro:** marque o pacote do carro ou dos carros que serão usados pelos participantes.
- **Skins:** marque apenas se forem necessárias para o evento.
- **Aplicativos ou extensões:** marque somente se forem necessários para a experiência ou operação da corrida.

A seleção representa os conteúdos obrigatórios. Não marque pacotes apenas porque são interessantes ou estão disponíveis na biblioteca.

O campo **Carro usado pelo piloto** é diferente da lista de requisitos: ele define o identificador do carro esperado na configuração de entrada no servidor. O Hub tenta sugerir esse ID a partir dos pacotes de carro selecionados e do nome da corrida. Se houver mais de uma opção possível ou a sugestão não for inequívoca, confira e preencha o ID correto manualmente.

O Hub também identifica a pista a partir dos requisitos selecionados. Por isso, inclua o pacote da pista correto e evite deixar várias pistas semelhantes ou conflitantes associadas à mesma corrida.

### 6.2 Como interpretar o diagnóstico de prontidão

O painel mostra uma mensagem de diagnóstico. Os principais casos são:

- **Selecione uma corrida:** nenhuma corrida foi escolhida.
- **Servidor principal pendente:** configure o servidor na aba Servidor antes de salvar os requisitos.
- **Selecione o carro usado pelo piloto:** o campo do carro está vazio; informe o ID correto.
- **Configuração pronta:** há uma corrida selecionada, servidor configurado e um ID de carro informado.

O indicador de prontidão é uma verificação básica da configuração. Ele não substitui a revisão humana dos pacotes selecionados, do carro, da pista, das versões e do funcionamento real do servidor.

## 7. Conferir a experiência do piloto

Depois de salvar, faça uma validação antes de anunciar a corrida:

1. Abra a corrida na área de **Corridas** do Hub.
2. Abra os detalhes da sessão e localize a seção de requisitos/conteúdo.
3. Confira se os pacotes esperados aparecem.
4. Em um launcher desktop de teste, confirme que o Assetto Corsa foi localizado.
5. Verifique se os requisitos podem ser baixados e instalados.
6. Confira se o estado de cada pacote fica como instalado e sem atualização pendente.
7. Só então teste a entrada no servidor.

Na tela da corrida, o fluxo do piloto é guiado pelo Hub:

- **Baixar requisitos:** baixa os pacotes ainda não baixados.
- **Instalar requisitos:** instala os pacotes baixados ou baixa e instala o que estiver faltando.
- **Reparar requisitos:** corrige arquivos ausentes ou alterados quando o sistema detectar dano.
- **Entrar no servidor:** aparece quando os requisitos estão válidos; antes de conectar, o Hub verifica os conteúdos, a identidade Steam e a configuração de entrada.

A instalação de conteúdos é feita no **launcher desktop**. Na versão web, o catálogo pode ser consultado, mas a instalação exige o launcher.

## 8. Exemplo prático: preparar uma corrida em uma pista específica

Imagine que a equipe vai publicar uma corrida com um carro de uma categoria e uma pista determinada.

1. Cadastre o ZIP do carro na Biblioteca e publique para os pilotos.
2. Cadastre o ZIP da pista e publique para os pilotos.
3. Se houver uma skin obrigatória, cadastre e publique também.
4. Se o carro depender de outro pacote, registre essa dependência no cadastro do carro.
5. Abra a aba Servidor e confirme o domínio/IP, as portas e a senha do servidor.
6. Abra a aba Corridas e selecione o evento correto.
7. No campo Carro usado pelo piloto, confirme o ID técnico do carro.
8. Marque o carro, a pista e a skin, se obrigatória, em Conteúdos obrigatórios.
9. Confira o diagnóstico e salve os requisitos.
10. Faça o teste com um launcher desktop limpo ou com um piloto de teste.

Resultado esperado: ao abrir a corrida, o piloto verá os requisitos daquela sessão, poderá baixar e instalar os pacotes e, quando tudo estiver validado, poderá seguir para a conexão com o servidor.

## 9. Problemas comuns e como resolver

| Problema | O que conferir |
|---|---|
| O botão de análise do ZIP não funciona | A análise exige o launcher desktop. Abra o Hub no aplicativo instalado. |
| O ZIP foi analisado, mas o piloto não consegue baixar | Teste a URL HTTPS direta em outro computador. Confira permissões, validade do link e se ele entrega o ZIP. |
| O pacote aparece como rascunho | Edite o pacote e selecione **Publicar para os pilotos**. |
| O pacote aparece como pausado | Edite o pacote e habilite a publicação. |
| O pacote não aparece na lista de requisitos | A lista de seleção mostra apenas pacotes aprovados e habilitados. Publique o pacote primeiro. |
| O Hub reclama de dependência | Confirme se a dependência existe na biblioteca e se o slug selecionado está correto. |
| O ID do carro parece incorreto | Confira o ID de destino do pacote e corrija o campo **Carro usado pelo piloto**. |
| O Hub não identifica a pista | Confirme se o pacote da pista correta está publicado e marcado nos requisitos da corrida. |
| O diagnóstico indica servidor pendente | Configure e salve o Servidor principal BSR na aba Servidor. |
| O piloto não consegue instalar | Confirme que ele está usando o launcher desktop, localizou o Assetto Corsa e tem espaço e acesso ao download. |
| O piloto recebe aviso de atualização ou reparo | Confira a versão publicada, o ZIP, o hash e a integridade do conteúdo instalado. |

## 10. Checklist do administrador antes de liberar uma corrida

Use esta lista em toda publicação:

- [ ] O ZIP foi analisado e os avisos foram revisados.
- [ ] O link HTTPS baixa o ZIP correto.
- [ ] Nome, tipo, autor e versão estão corretos.
- [ ] Slug e ID de destino foram conferidos.
- [ ] Hash SHA-256 e tamanho correspondem ao arquivo publicado.
- [ ] Dependências necessárias foram cadastradas.
- [ ] O conteúdo está publicado e habilitado.
- [ ] O servidor principal está configurado.
- [ ] A corrida correta foi selecionada.
- [ ] O ID do carro está correto.
- [ ] A pista correta está entre os requisitos.
- [ ] Os demais conteúdos obrigatórios foram marcados.
- [ ] Os requisitos foram salvos.
- [ ] Um teste no launcher desktop confirmou download, instalação e entrada no servidor.

## 11. Boas práticas para a equipe

- Use nomes claros e versões consistentes.
- Publique somente arquivos revisados e autorizados.
- Evite cadastrar o mesmo pacote várias vezes com slugs diferentes.
- Não altere um ZIP sem atualizar URL, hash e tamanho.
- Marque dependências somente quando forem realmente necessárias.
- Não torne um pacote obrigatório sem testar o download e a instalação.
- Antes de editar requisitos de uma corrida, confira se está alterando o evento correto.
- Após qualquer mudança de carro, pista, versão ou servidor, repita o teste de entrada.
- Não divulgue senhas do servidor em campos públicos.

---

**Referência de navegação:** BSR Racing Hub → **Conteúdo** → **Central de Conteúdo — Publicação e requisitos** → **Biblioteca / Corridas / Servidor**.

**Documento para uso interno da administração BSR.**
