(function () {
  'use strict';
  const B = window.BSR;
  const C = window.BSRComponents;

  function optionList(items, value, label) {
    return items.map(item => '<option value="' + B.escape(item[value]) + '">' + B.escape(item[label]) + '</option>').join('');
  }

  function bytesLabel(value) {
    const size = Number(value) || 0;
    return size < 1024 ? size + ' B' : (size / 1024).toFixed(1).replace('.', ',') + ' KB';
  }

  function dateLabel(value) {
    const date = new Date(value || '');
    return Number.isNaN(date.getTime()) ? 'Data não informada' : date.toLocaleDateString('pt-BR');
  }

  function uniqueOptions(items, key, label) {
    const found = new Map();
    items.forEach(item => {
      const id = String(item[key] || '');
      if (id && !found.has(id)) found.set(id, { id, name:item[label] || id });
    });
    return [...found.values()].sort((a,b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  async function render() {
    const view = document.getElementById('view');
    const desktop = window.electronAPI?.setups;
    const session = window.BSR_API?.readSession?.();
    view.innerHTML = C.sectionHead('GARAGEM DA COMUNIDADE','Setups compartilhados','', 'Publique seus acertos e encontre configurações compartilhadas por outros pilotos.') +
      '<div class="setups-loading">' + C.empty('Carregando biblioteca','Lendo os setups locais e a comunidade BSR…') + '</div>';

    const [localResult, sharedResult] = await Promise.all([
      desktop?.scanLocal ? desktop.scanLocal().catch(error => ({ error:error.message, setups:[], cars:[], tracks:[] })) : Promise.resolve({ available:false, setups:[], cars:[], tracks:[] }),
      window.BSR_API?.getSharedSetups ? window.BSR_API.getSharedSetups().catch(error => ({ error:error.message, setups:[] })) : Promise.resolve([])
    ]);
    const local = localResult || { setups:[], cars:[], tracks:[] };
    const shared = Array.isArray(sharedResult) ? sharedResult : [];
    const cars = local.cars || [];
    const tracks = local.tracks || [];
    const carOptions = uniqueOptions(cars.concat(shared.map(item => ({ id:item.carId, name:item.carName || item.carId }))), 'id', 'name');
    const trackOptions = uniqueOptions(tracks.concat(shared.map(item => ({ id:item.trackId, name:item.trackName || item.trackId }))), 'id', 'name');
    const carNames = new Map(carOptions.map(item => [item.id, item.name]));
    const trackNames = new Map(trackOptions.map(item => [item.id, item.name]));
    const localSetups = local.setups || [];
    const canPublish = Boolean(desktop?.publish && session?.sessionToken);
    const localOptions = localSetups.length
      ? localSetups.map(item => '<option value="' + B.escape(item.id) + '">' + B.escape(item.name + ' · ' + (carNames.get(item.carId) || item.carId) + ' · ' + (trackNames.get(item.trackId) || item.trackId)) + '</option>').join('')
      : '<option value="">Nenhum arquivo .ini válido encontrado</option>';
    const carSelectOptions = cars.length ? optionList(cars, 'id', 'name') : '<option value="">Nenhum carro detectado</option>';
    const trackSelectOptions = tracks.length ? optionList(tracks, 'id', 'name') : '<option value="">Nenhuma pista detectada</option>';

    view.innerHTML = C.sectionHead('GARAGEM DA COMUNIDADE','Setups compartilhados','<button class="button" id="refreshSetups" type="button">↻ Atualizar</button>', 'Publique seus acertos e encontre configurações compartilhadas por outros pilotos.') +
      '<div class="setups-workspace">' +
        '<section class="panel setup-publish-panel">' +
          '<div class="setup-panel-heading"><div><span>CONTRIBUA COM A COMUNIDADE</span><h3>Publicar setup</h3><p>O launcher lê a pasta padrão do Assetto Corsa. O arquivo original não será movido nem alterado.</p></div><b class="setup-local-count">' + localSetups.length + ' local(is)</b></div>' +
          (!desktop ? C.empty('Abra no launcher','A leitura dos arquivos locais e a instalação de setups estão disponíveis no BSR Racing Hub Launcher.') :
            '<div class="setup-local-path"><small>PASTA DE SETUPS DETECTADA</small><span>' + B.escape(local.rootPath || 'Documentos/Assetto Corsa/setups') + '</span></div>' +
            '<label class="setup-field"><span>Arquivo salvo no computador</span><select id="setupLocalFile" ' + (localSetups.length ? '' : 'disabled') + '>' + localOptions + '</select></label>' +
            '<div class="setup-form-grid"><label class="setup-field"><span>Carro correspondente</span><select id="setupPublishCar" ' + (cars.length ? '' : 'disabled') + '>' + carSelectOptions + '</select></label><label class="setup-field"><span>Pista correspondente</span><select id="setupPublishTrack" ' + (tracks.length ? '' : 'disabled') + '>' + trackSelectOptions + '</select></label></div>' +
            '<label class="setup-field"><span>Nome do setup</span><input id="setupPublishName" maxlength="100" placeholder="Ex.: Qualificação · baixa asa"></label>' +
            '<label class="setup-field"><span>Descrição ou observações <small>OPCIONAL</small></span><textarea id="setupPublishDescription" maxlength="1200" rows="3" placeholder="Combustível, pressão dos pneus, condições da pista, observações de pilotagem…"></textarea></label>' +
            '<button class="button primary setup-publish-button" id="publishSetupButton" type="button" ' + (!localSetups.length || !cars.length || !tracks.length || !canPublish ? 'disabled' : '') + '>Publicar setup</button>' +
            '<p class="setup-help">' + (!session?.sessionToken ? 'Entre com sua conta Steam para publicar.' : (!localSetups.length ? 'Nenhum setup .ini válido foi encontrado. Salve um setup no Assetto Corsa e atualize esta área.' : (!cars.length || !tracks.length ? 'Localize uma instalação do Assetto Corsa com carros e pistas instalados.' : 'Formato aceito: arquivo .ini de setup do Assetto Corsa, até 2 MB.'))) + '</p>'
          ) +
        '</section>' +
        '<section class="panel setup-library-panel">' +
          '<div class="setup-panel-heading"><div><span>ACERTO COMPARTILHADO</span><h3>Biblioteca da comunidade</h3><p>Filtre por carro ou pista e instale uma cópia na pasta correta.</p></div><b class="setup-local-count">' + shared.length + ' publicado(s)</b></div>' +
          '<div class="setup-filter-grid"><label class="setup-field"><span>Filtrar por carro</span><select id="sharedSetupCar"><option value="">Todos os carros</option>' + optionList(carOptions, 'id', 'name') + '</select></label><label class="setup-field"><span>Filtrar por pista</span><select id="sharedSetupTrack"><option value="">Todas as pistas</option>' + optionList(trackOptions, 'id', 'name') + '</select></label></div>' +
          '<div class="shared-setup-list" id="sharedSetupList"></div>' +
        '</section>' +
      '</div>';

    const renderShared = () => {
      const carFilter = document.getElementById('sharedSetupCar').value;
      const trackFilter = document.getElementById('sharedSetupTrack').value;
      const items = shared.filter(item => (!carFilter || item.carId === carFilter) && (!trackFilter || item.trackId === trackFilter));
      const root = document.getElementById('sharedSetupList');
      root.innerHTML = items.length ? items.map(item => {
        const count = Number(item.downloadCount) || 0;
        return '<article class="shared-setup-card">' +
          '<div class="shared-setup-tags"><span>' + B.escape(carNames.get(item.carId) || item.carName || item.carId) + '</span><span>' + B.escape(trackNames.get(item.trackId) || item.trackName || item.trackId) + '</span></div>' +
          '<h4>' + B.escape(item.title || 'Setup BSR') + '</h4>' +
          '<p>' + B.escape(item.description || 'Sem observações adicionais.') + '</p>' +
          '<div class="shared-setup-meta"><span>Por <b>' + B.escape(item.authorName || 'Piloto BSR') + '</b></span><span>' + dateLabel(item.createdAt) + '</span></div>' +
          '<div class="shared-setup-footer"><small>' + bytesLabel(item.sizeBytes) + ' · ' + count + ' download(s)</small><button class="button" type="button" data-install-shared-setup="' + B.escape(item.objectId) + '" ' + (!desktop?.install || !session?.sessionToken ? 'disabled' : '') + '>Baixar e instalar</button></div>' +
          '</article>';
      }).join('') : C.empty('Nenhum setup encontrado', shared.length ? 'Não há setups para os filtros selecionados.' : (sharedResult?.error || 'Quando os pilotos publicarem setups, eles aparecerão nesta biblioteca.'));
      root.querySelectorAll('[data-install-shared-setup]').forEach(button => button.addEventListener('click', async () => {
        const item = shared.find(entry => entry.objectId === button.dataset.installSharedSetup);
        if (!item || !desktop?.install || !session?.sessionToken) return;
        button.disabled = true;
        button.textContent = 'Validando arquivo…';
        try {
          const result = await desktop.install(item, session.sessionToken);
          C.toast(result.alreadyInstalled ? 'Setup já instalado' : 'Setup instalado', result.alreadyInstalled ? 'Uma cópia idêntica já existe na pasta de setups.' : 'Salvo como ' + result.name + '. Nenhum arquivo original foi sobrescrito.', 'success');
          button.textContent = result.alreadyInstalled ? 'Já instalado' : 'Instalado';
        } catch (error) {
          button.disabled = false;
          button.textContent = 'Baixar e instalar';
          C.toast('Não foi possível instalar', error.message, 'error');
        }
      }));
    };

    document.getElementById('sharedSetupCar').addEventListener('change', renderShared);
    document.getElementById('sharedSetupTrack').addEventListener('change', renderShared);
    renderShared();

    const localSelect = document.getElementById('setupLocalFile');
    const nameInput = document.getElementById('setupPublishName');
    const carSelect = document.getElementById('setupPublishCar');
    const trackSelect = document.getElementById('setupPublishTrack');
    const updateLocalSelection = () => {
      const selected = localSetups.find(item => item.id === localSelect.value);
      if (!selected) return;
      if (cars.some(item => item.id === selected.carId)) carSelect.value = selected.carId;
      if (tracks.some(item => item.id === selected.trackId)) trackSelect.value = selected.trackId;
      if (!nameInput.value.trim()) nameInput.value = selected.name;
    };
    localSelect?.addEventListener('change', updateLocalSelection);
    updateLocalSelection();

    document.getElementById('publishSetupButton')?.addEventListener('click', async buttonEvent => {
      const button = buttonEvent.currentTarget;
      const activeSession = window.BSR_API?.readSession?.();
      if (!activeSession?.sessionToken) {
        C.toast('Entre com a Steam','A publicação de setups exige uma conta autenticada.','error');
        return;
      }
      const payload = {
        setupId:localSelect.value,
        carId:carSelect.value,
        trackId:trackSelect.value,
        title:nameInput.value.trim(),
        description:document.getElementById('setupPublishDescription').value.trim()
      };
      button.disabled = true;
      button.textContent = 'Publicando…';
      try {
        const result = await desktop.publish(payload, activeSession.sessionToken);
        C.toast(result.duplicate ? 'Setup já compartilhado' : 'Setup publicado', result.duplicate ? 'Já existe um arquivo idêntico para este carro e pista.' : 'O setup agora está disponível na biblioteca da comunidade.', 'success');
        await render();
      } catch (error) {
        button.disabled = false;
        button.textContent = 'Publicar setup';
        C.toast('Falha ao publicar setup', error.message, 'error');
      }
    });

    document.getElementById('refreshSetups')?.addEventListener('click', () => render().catch(error => C.toast('Falha ao atualizar', error.message, 'error')));
  }

  window.BSRSetupsPage = { render };
})();