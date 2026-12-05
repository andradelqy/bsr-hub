(function () {
  'use strict';

  const SOCKET_URL = 'wss://br.assettohosting.com:10847/api/race-control';
  const MAP_ORIGIN = 'https://br.assettohosting.com:10847';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const EMPTY_DATE = '0001-01-01T00:00:00Z';
  const RECONNECT_MIN_MS = 3000;
  const RECONNECT_MAX_MS = 20000;

  let root = null;
  let socket = null;
  let reconnectTimer = null;
  let reconnectDelay = RECONNECT_MIN_MS;
  let stopped = true;
  let status = null;
  let mapGeometry = null;
  let drivers = new Map();
  let carToGuid = Object.create(null);
  let earlyUpdates = [];
  let animationFrame = 0;
  let mapFrame = null;
  let mapPlane = null;
  let markerSvg = null;
  let markerLayer = null;
  let mapResizeObserver = null;
  let markerNodes = new Map();

  function element(name, attributes) {
    const node = document.createElementNS(SVG_NS, name);
    Object.entries(attributes || {}).forEach(function (entry) {
      node.setAttribute(entry[0], String(entry[1]));
    });
    return node;
  }

  function finite(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function projectPosition(position, mapData) {
    if (!position || !mapData) return null;
    const scale = finite(mapData.scale_factor, 0);
    if (scale <= 0) return null;
    const x = ((finite(position.X, NaN) + finite(mapData.offset_x, 0)) / scale)
      + finite(mapData.padding, 0);
    const y = ((finite(position.Z, NaN) + finite(mapData.offset_y, 0)) / scale)
      + finite(mapData.padding, 0);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y };
  }

  function getMapGeometry(mapData) {
    const width = finite(mapData && mapData.width, 0);
    const height = finite(mapData && mapData.height, 0);
    if (width <= 0 || height <= 0) return null;
    const rotated = height / width > 1.07;
    return {
      width,
      height,
      rotated,
      viewWidth: rotated ? height : width,
      viewHeight: rotated ? width : height,
      transform: rotated ? 'translate(' + height + ' 0) rotate(90)' : ''
    };
  }

  function getMapUrl(sessionInfo) {
    const track = String(sessionInfo && sessionInfo.Track || '').trim();
    const layout = String(sessionInfo && sessionInfo.TrackConfig || '').trim();
    if (!track) return '';
    const suffix = layout ? '/' + encodeURIComponent(layout) : '';
    return MAP_ORIGIN + '/content/tracks/' + encodeURIComponent(track) + suffix + '/map.png';
  }

  function colorFor(guid) {
    let hash = 0;
    const value = String(guid || '');
    for (let index = 0; index < value.length; index += 1) {
      hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
    }
    return ['#a6e7bd', '#f1cf75', '#85c9ee', '#ed9baf', '#c3a1f4', '#f3a879'][hash % 6];
  }

  function setStatus(message, state) {
    if (!root) return;
    const statusNode = root.querySelector('[data-live-status]');
    const stateNode = root.querySelector('[data-live-state]');
    if (statusNode) statusNode.textContent = message;
    if (stateNode) {
      stateNode.textContent = state === 'online' ? 'AO VIVO' : state === 'error' ? 'OFFLINE' : 'CONECTANDO';
      stateNode.setAttribute('data-state', state || 'connecting');
    }
    root.setAttribute('data-live-state', state || 'connecting');
  }

  function setHeader() {
    if (!root || !status) return;
    const server = root.querySelector('[data-live-server]');
    const track = root.querySelector('[data-live-track]');
    if (server) server.textContent = 'LIVE TIMING · BSR 1';
    if (track) {
      const info = status.TrackInfo || {};
      const name = info.name || status.SessionInfo && status.SessionInfo.Track || 'Pista do servidor';
      const layout = status.SessionInfo && status.SessionInfo.TrackConfig;
      track.textContent = name + (layout ? ' · ' + layout : '');
    }
  }

  function updateCount() {
    if (!root) return;
    const count = root.querySelector('[data-live-count]');
    if (!count) return;
    const visible = Array.from(drivers.values()).filter(function (driver) {
      return driver.position && driver.loaded !== false && !driver.spectator;
    }).length;
    count.textContent = visible + (visible === 1 ? ' CARRO' : ' CARROS');
  }

  function syncMapPlane() {
    if (!mapFrame || !mapPlane || !mapGeometry) return;
    const frameWidth = mapFrame.clientWidth;
    const frameHeight = mapFrame.clientHeight;
    if (!frameWidth || !frameHeight) return;

    mapPlane.style.width = (mapGeometry.rotated ? frameHeight : frameWidth) + 'px';
    mapPlane.style.height = (mapGeometry.rotated ? frameWidth : frameHeight) + 'px';
  }

  function clearMap() {
    if (mapResizeObserver) mapResizeObserver.disconnect();
    mapResizeObserver = null;
    mapFrame = null;
    mapPlane = null;
    markerSvg = null;
    markerLayer = null;
    markerNodes.clear();
    const mount = root && root.querySelector('[data-live-map]');
    if (mount) mount.replaceChildren();
  }

  function buildMap() {
    if (!root || !status) return;
    const session = status.SessionInfo || {};
    const geometry = getMapGeometry(status.TrackMapData);
    const url = getMapUrl(session);
    const mount = root.querySelector('[data-live-map]');
    if (!mount || !geometry || !url) {
      clearMap();
      setStatus('Aguardando mapa e sessão do servidor', 'connecting');
      return;
    }

    mapGeometry = geometry;
    clearMap();

    mapFrame = document.createElement('div');
    mapFrame.className = 'bsr-live-map-frame';
    mapFrame.style.aspectRatio = geometry.viewWidth + ' / ' + geometry.viewHeight;
    mapFrame.setAttribute('role', 'img');
    mapFrame.setAttribute('aria-label', 'Traçado da pista e posições ao vivo dos carros');

    mapPlane = document.createElement('div');
    mapPlane.className = 'bsr-live-map-plane';
    mapPlane.style.position = 'absolute';
    mapPlane.style.top = '0';
    mapPlane.style.left = geometry.rotated ? '100%' : '0';
    mapPlane.style.transformOrigin = 'top left';
    mapPlane.style.transform = geometry.rotated ? 'rotate(90deg)' : 'none';

    const image = document.createElement('img');
    image.className = 'bsr-live-track-image';
    image.src = url;
    image.alt = '';
    image.draggable = false;
    image.decoding = 'async';
    image.addEventListener('load', function () {
      if (root) root.setAttribute('data-map-loaded', 'true');
    }, { once: true });
    image.addEventListener('error', function () {
      setStatus('Não foi possível carregar o mapa desta pista', 'error');
    }, { once: true });

    markerSvg = element('svg', {
      viewBox: '0 0 ' + geometry.width + ' ' + geometry.height,
      preserveAspectRatio: 'none',
      'aria-hidden': 'true'
    });
    markerSvg.classList.add('bsr-live-marker-svg');
    markerLayer = element('g', { 'data-live-markers': 'true' });
    markerSvg.appendChild(markerLayer);

    mapPlane.appendChild(image);
    mapPlane.appendChild(markerSvg);
    mapFrame.appendChild(mapPlane);
    mount.appendChild(mapFrame);
    syncMapPlane();
    if (typeof ResizeObserver === 'function') {
      mapResizeObserver = new ResizeObserver(syncMapPlane);
      mapResizeObserver.observe(mapFrame);
    }
    setHeader();
  }

  function addMarker(guid, driver) {
    if (!markerLayer || markerNodes.has(guid)) return markerNodes.get(guid);
    const color = colorFor(guid);
    const marker = element('g', { class: 'bsr-live-car', 'data-driver': guid });
    const arrow = element('path', {
      d: 'M 0,-10 L 7,8 L 0,4 L -7,8 Z',
      fill: color,
      stroke: '#07110c',
      'stroke-width': 1.6,
      'stroke-linejoin': 'round',
      class: 'bsr-live-car-arrow'
    });
    marker.appendChild(arrow);

    const label = element('g', { class: 'bsr-live-car-label' });
    if (mapGeometry && mapGeometry.rotated) label.setAttribute('transform', 'rotate(-90)');
    const initials = String(driver.initials || driver.name || 'CARRO').trim().slice(0, 12);
    const text = element('text', {
      x: 12, y: 3.5,
      fill: '#f5fff8',
      'font-size': 11,
      'font-family': 'Arial, sans-serif',
      'font-weight': 700,
      'letter-spacing': '.4'
    });
    text.textContent = initials;
    const positionText = element('text', {
      x: 12, y: -9,
      fill: color,
      'font-size': 8,
      'font-family': 'Arial, sans-serif',
      'font-weight': 800
    });
    positionText.textContent = driver.positionNumber > 0 ? 'P' + driver.positionNumber : '';
    label.appendChild(positionText);
    label.appendChild(text);
    marker.appendChild(label);
    const title = element('title');
    title.textContent = driver.name || initials;
    marker.appendChild(title);
    markerLayer.appendChild(marker);
    markerNodes.set(guid, marker);
    return marker;
  }

  function renderMarkers() {
    if (!root || !status || !markerLayer || !mapGeometry) return;
    drivers.forEach(function (driver, guid) {
      const point = projectPosition(driver.position, status.TrackMapData);
      if (!point || driver.loaded === false || driver.spectator) {
        const old = markerNodes.get(guid);
        if (old) old.remove();
        markerNodes.delete(guid);
        return;
      }
      const marker = addMarker(guid, driver);
      const mapScale = mapPlane && mapGeometry
        ? mapPlane.clientWidth / mapGeometry.width
        : 1;
      const markerScale = mapScale > 0 ? 1 / mapScale : 1;
      marker.setAttribute(
        'transform',
        'translate(' + point.x.toFixed(2) + ' ' + point.y.toFixed(2) + ') scale(' + markerScale.toFixed(3) + ')'
      );
      const angle = 180 + finite(driver.rotation && driver.rotation.X, 0) * (180 / Math.PI);
      const arrow = marker.querySelector('.bsr-live-car-arrow');
      if (arrow) arrow.setAttribute('transform', 'rotate(' + angle.toFixed(1) + ')');
      const labels = marker.querySelectorAll('.bsr-live-car-label text');
      if (labels[0]) labels[0].textContent = driver.positionNumber > 0 ? 'P' + driver.positionNumber : '';
      if (labels[1]) labels[1].textContent = String(driver.initials || driver.name || 'CARRO').trim().slice(0, 12);
      const title = marker.querySelector('title');
      if (title) title.textContent = (driver.positionNumber > 0 ? 'P' + driver.positionNumber + ' · ' : '') + (driver.name || driver.initials || 'Carro');
    });

    markerNodes.forEach(function (node, guid) {
      if (!drivers.has(guid)) {
        node.remove();
        markerNodes.delete(guid);
      }
    });
    updateCount();
  }

  function scheduleRender() {
    if (animationFrame || typeof requestAnimationFrame !== 'function') {
      if (!animationFrame) renderMarkers();
      return;
    }
    animationFrame = requestAnimationFrame(function () {
      animationFrame = 0;
      renderMarkers();
    });
  }

  function driverFromSnapshot(key, entry) {
    const info = entry && entry.CarInfo || {};
    const guid = String(info.DriverGUID || key || '');
    if (!guid) return null;
    const loadedTime = entry.LoadedTime && String(entry.LoadedTime);
    const loaded = Boolean(loadedTime && loadedTime !== EMPTY_DATE);
    return {
      guid,
      carId: finite(info.CarID, -1),
      name: String(info.DriverName || info.DriverInitials || 'Piloto'),
      initials: String(info.DriverInitials || ''),
      raceNumber: finite(info.RaceNumber, 0),
      positionNumber: finite(entry.Position, 0),
      position: entry.LastPos || null,
      rotation: entry.Rotation || null,
      loaded,
      spectator: Boolean(info.IsSpectator),
      inPits: Boolean(entry.IsInPits)
    };
  }

  function applySnapshot(message) {
    status = message;
    drivers.clear();
    carToGuid = Object.assign(Object.create(null), message.CarIDToGUID || {});
    const connected = message.ConnectedDrivers && message.ConnectedDrivers.Drivers || {};
    Object.keys(connected).forEach(function (key) {
      const driver = driverFromSnapshot(key, connected[key]);
      if (!driver) return;
      drivers.set(driver.guid, driver);
      if (driver.carId >= 0) carToGuid[String(driver.carId)] = driver.guid;
    });
    buildMap();
    setHeader();
    setStatus('Conectado ao servidor · dados em tempo real', 'online');
    const queued = earlyUpdates;
    earlyUpdates = [];
    queued.forEach(applyPositionUpdate);
    scheduleRender();
  }

  function applyPositionUpdate(message) {
    if (!message || !status) return;
    const carId = String(message.CarID);
    const guid = carToGuid[carId];
    if (!guid) return;
    let driver = drivers.get(guid);
    if (!driver) {
      driver = {
        guid,
        carId: finite(message.CarID, -1),
        name: 'Piloto',
        initials: '',
        positionNumber: 0,
        loaded: true,
        spectator: false
      };
      drivers.set(guid, driver);
    }
    driver.position = message.Pos || driver.position;
    driver.rotation = message.Rotation || driver.rotation;
    driver.positionNumber = finite(message.RacePosition, driver.positionNumber);
    driver.inPits = Boolean(message.IsInPits);
    scheduleRender();
  }

  function handleMessage(event) {
    if (!event || typeof event !== 'object') return;
    const message = event.Message;
    switch (Number(event.EventType)) {
      case 200:
        if (message && message.SessionInfo && message.TrackMapData) applySnapshot(message);
        break;
      case 53:
        if (status) applyPositionUpdate(message);
        else if (message && earlyUpdates.length < 120) earlyUpdates.push(message);
        break;
      case 51:
        if (status && message && message.DriverGUID) {
          const guid = String(message.DriverGUID);
          const previous = drivers.get(guid) || {};
          drivers.set(guid, Object.assign({}, previous, {
            guid,
            carId: finite(message.CarID, previous.carId),
            name: String(message.DriverName || previous.name || 'Piloto'),
            initials: String(message.DriverInitials || previous.initials || ''),
            raceNumber: finite(message.RaceNumber, previous.raceNumber),
            loaded: false,
            spectator: Boolean(message.IsSpectator)
          }));
          if (message.CarID !== undefined) carToGuid[String(message.CarID)] = guid;
          updateCount();
        }
        break;
      case 52: {
        const guid = message && typeof message === 'object' ? message.DriverGUID : message;
        if (guid != null) {
          drivers.delete(String(guid));
          const marker = markerNodes.get(String(guid));
          if (marker) marker.remove();
          markerNodes.delete(String(guid));
          updateCount();
        }
        break;
      }
      case 58: {
        const guid = carToGuid[String(message)];
        const driver = guid && drivers.get(guid);
        if (driver) {
          driver.loaded = true;
          scheduleRender();
        }
        break;
      }
      case 50:
        if (status) buildMap();
        scheduleRender();
        break;
      default:
        break;
    }
  }

  function connect() {
    if (stopped || !root || !root.isConnected) return;
    setStatus('Conectando ao servidor BSR 1…', 'connecting');
    if (typeof WebSocket !== 'function') {
      setStatus('WebSocket não disponível neste navegador', 'error');
      return;
    }
    try {
      socket = new WebSocket(SOCKET_URL);
    } catch (_) {
      scheduleReconnect();
      return;
    }
    socket.addEventListener('open', function () {
      reconnectDelay = RECONNECT_MIN_MS;
      setStatus('Conectado · recebendo dados da pista', 'connecting');
    });
    socket.addEventListener('message', function (event) {
      try {
        handleMessage(JSON.parse(event.data));
      } catch (_) {
        // Uma mensagem inválida não deve interromper o restante do live timing.
      }
    });
    socket.addEventListener('error', function () {
      setStatus('Falha na conexão com o live timing', 'error');
    });
    socket.addEventListener('close', function () {
      socket = null;
      if (!stopped) {
        setStatus('Conexão interrompida · tentando reconectar', 'error');
        scheduleReconnect();
      }
    });
  }

  function scheduleReconnect() {
    if (stopped || reconnectTimer) return;
    reconnectTimer = setTimeout(function () {
      reconnectTimer = null;
      connect();
    }, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 1.6, RECONNECT_MAX_MS);
  }

  function start() {
    stop();
    root = document.getElementById('bsrLiveTrackMap');
    if (!root) return;
    stopped = false;
    status = null;
    mapGeometry = null;
    drivers = new Map();
    carToGuid = Object.create(null);
    earlyUpdates = [];
    markerNodes = new Map();
    clearMap();
    connect();
  }

  function stop() {
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    if (animationFrame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    const current = socket;
    socket = null;
    if (current && current.readyState < 2) {
      current.onclose = null;
      try { current.close(1000, 'BSR navigation'); } catch (_) {}
    }
    if (mapResizeObserver) mapResizeObserver.disconnect();
    mapResizeObserver = null;
    root = null;
    status = null;
    mapGeometry = null;
    drivers.clear();
    carToGuid = Object.create(null);
    earlyUpdates = [];
    markerNodes.clear();
    mapFrame = null;
    mapPlane = null;
    markerSvg = null;
    markerLayer = null;
  }

  window.BSRLiveMap = {
    start,
    stop,
    __test: {
      projectPosition,
      getMapGeometry,
      getMapUrl,
      driverFromSnapshot
    }
  };
})();