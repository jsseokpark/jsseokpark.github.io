(() => {
  'use strict';

  const menuToggle = document.querySelector('.menu-toggle');
  const primaryNav = document.querySelector('#primary-nav');
  if (menuToggle && primaryNav) {
    menuToggle.addEventListener('click', () => {
      const isOpen = primaryNav.classList.toggle('is-open');
      menuToggle.setAttribute('aria-expanded', String(isOpen));
    });
    primaryNav.addEventListener('click', (event) => {
      if (event.target.matches('a')) {
        primaryNav.classList.remove('is-open');
        menuToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  const board = document.querySelector('#game-board');
  if (!board) return;
  const scoreEl = document.querySelector('#score');
  const highScoreEl = document.querySelector('#high-score');
  const difficultyEl = document.querySelector('#difficulty');
  const statusEl = document.querySelector('#game-status');
  const startButton = document.querySelector('#start-button');
  const pauseButton = document.querySelector('#pause-button');
  const restartButton = document.querySelector('#restart-button');
  const SIZE = 20;
  const ENEMY_COUNT = 4;
  const ENEMY_LIFETIME = 6000;
  const RESPAWN_DELAY = 2000;
  const DIRECTIONS = { up:{x:0,y:-1}, down:{x:0,y:1}, left:{x:-1,y:0}, right:{x:1,y:0} };
  const cells = [];
  let snake, direction, queuedDirection, food, enemies, explosions, score, highScore, running, paused, gameTimer, enemyTimer, explosionTimer, respawnTimer;

  for (let i = 0; i < SIZE * SIZE; i += 1) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.setAttribute('aria-hidden', 'true');
    board.appendChild(cell);
    cells.push(cell);
  }

  const keyOf = (point) => `${point.x},${point.y}`;
  const samePoint = (a, b) => a && b && a.x === b.x && a.y === b.y;
  const inside = (point) => point.x >= 0 && point.x < SIZE && point.y >= 0 && point.y < SIZE;
  const occupied = (point, includeFood = true) => snake.some((part) => samePoint(part, point)) || enemies.some((enemy) => samePoint(enemy, point)) || (includeFood && samePoint(food, point));
  const randomPoint = () => ({ x: Math.floor(Math.random() * SIZE), y: Math.floor(Math.random() * SIZE) });
  const freePoint = () => {
    let point = randomPoint();
    let attempts = 0;
    while ((occupied(point) || explosions.some((blast) => samePoint(blast, point))) && attempts < 500) { point = randomPoint(); attempts += 1; }
    return point;
  };

  function draw() {
    cells.forEach((cell) => { cell.className = 'cell'; });
    if (food) cells[food.y * SIZE + food.x].classList.add('food');
    snake.forEach((part, index) => { cells[part.y * SIZE + part.x].classList.add(index === 0 ? 'snake-head' : 'snake'); });
    enemies.forEach((enemy) => { cells[enemy.y * SIZE + enemy.x].classList.add('enemy'); });
    explosions.forEach((blast) => { cells[blast.y * SIZE + blast.x].classList.add('explosion'); });
  }

  function clearTimers() {
    [gameTimer, enemyTimer, explosionTimer, respawnTimer].forEach((timer) => { if (timer) clearTimeout(timer); });
    gameTimer = null; enemyTimer = null; explosionTimer = null; respawnTimer = null;
  }

  function setStatus(message) { if (statusEl) statusEl.textContent = message; }
  function updateHud() { scoreEl.textContent = String(score); highScoreEl.textContent = String(highScore); difficultyEl.textContent = String(Math.max(1, Math.floor(score / 50) + 1)); }

  function resetState() {
    clearTimers();
    snake = [{ x:10, y:10 }, { x:9, y:10 }, { x:8, y:10 }];
    direction = DIRECTIONS.right; queuedDirection = direction; enemies = []; explosions = []; score = 0; food = null; running = false; paused = false;
    highScore = Number.parseInt(localStorage.getItem('developer-snake-high-score') || '0', 10) || 0;
    food = freePoint();
    spawnEnemies();
    updateHud(); draw();
  }

  function spawnEnemies() {
    enemies = [];
    for (let i = 0; i < ENEMY_COUNT; i += 1) {
      const point = freePoint();
      const choices = Object.values(DIRECTIONS).filter((candidate) => inside({ x:point.x + candidate.x, y:point.y + candidate.y }));
      enemies.push({ ...point, direction: choices[Math.floor(Math.random() * choices.length)] || DIRECTIONS.left });
    }
  }

  function beginEnemyCycle() {
    if (enemyTimer) clearInterval(enemyTimer);
    enemyTimer = setInterval(moveEnemies, 420);
    if (explosionTimer) clearTimeout(explosionTimer);
    explosionTimer = setTimeout(explodeEnemies, ENEMY_LIFETIME);
  }

  function chooseEnemyDirection(enemy) {
    const options = Object.values(DIRECTIONS).filter((candidate) => inside({ x:enemy.x + candidate.x, y:enemy.y + candidate.y }));
    return options[Math.floor(Math.random() * options.length)] || enemy.direction;
  }

  function moveEnemies() {
    if (!running || paused || explosions.length) return;
    const next = enemies.map((enemy) => {
      const candidateDirection = Math.random() < .35 ? chooseEnemyDirection(enemy) : enemy.direction;
      const point = { x:enemy.x + candidateDirection.x, y:enemy.y + candidateDirection.y };
      return inside(point) && !samePoint(point, food) ? { ...enemy, ...point, direction:candidateDirection } : { ...enemy, direction:chooseEnemyDirection(enemy) };
    });
    const collisions = new Set();
    next.forEach((enemy, index) => { next.slice(index + 1).forEach((other, otherIndex) => { if (samePoint(enemy, other)) { collisions.add(index); collisions.add(index + otherIndex + 1); } }); });
    enemies = next.filter((_, index) => !collisions.has(index));
    if (enemies.length < 2 && running) { while (enemies.length < ENEMY_COUNT) { const point = freePoint(); enemies.push({ ...point, direction:chooseEnemyDirection({ ...point, direction:DIRECTIONS.left }) }); } }
    draw();
  }

  function explodeEnemies() {
    if (!running || paused) { explosionTimer = setTimeout(explodeEnemies, 500); return; }
    explosions = enemies.map((enemy) => ({ x:enemy.x, y:enemy.y }));
    enemies = [];
    draw();
    if (snake.some((part) => explosions.some((blast) => samePoint(part, blast)))) { endGame('폭발에 닿았습니다. 게임 오버!'); return; }
    if (respawnTimer) clearTimeout(respawnTimer);
    respawnTimer = setTimeout(() => { explosions = []; spawnEnemies(); beginEnemyCycle(); draw(); }, RESPAWN_DELAY);
  }

  function setDirection(nextDirection) {
    const next = DIRECTIONS[nextDirection] || nextDirection;
    if (!next || (next.x === -direction.x && next.y === -direction.y)) return;
    queuedDirection = next;
  }

  function tick() {
    if (!running || paused || explosions.length) return;
    direction = queuedDirection;
    const head = { x:snake[0].x + direction.x, y:snake[0].y + direction.y };
    if (!inside(head) || snake.some((part) => samePoint(part, head)) || enemies.some((enemy) => samePoint(enemy, head))) { endGame('충돌했습니다. 게임 오버!'); return; }
    snake.unshift(head);
    if (samePoint(head, food)) { score += 10; food = freePoint(); } else { snake.pop(); }
    if (score > highScore) { highScore = score; localStorage.setItem('developer-snake-high-score', String(highScore)); }
    updateHud(); draw();
  }

  function scheduleTick() {
    if (gameTimer) clearInterval(gameTimer);
    const speed = Math.max(70, 180 - (Math.max(0, Math.floor(score / 50)) * 10));
    gameTimer = setInterval(tick, speed);
  }

  function startGame() { resetState(); running = true; paused = false; startButton.disabled = true; pauseButton.disabled = false; pauseButton.textContent = '일시정지'; setStatus('게임 진행 중'); scheduleTick(); beginEnemyCycle(); }
  function endGame(message) { running = false; paused = false; clearTimers(); startButton.disabled = false; pauseButton.disabled = true; setStatus(message); draw(); }
  function togglePause() { if (!running) return; paused = !paused; pauseButton.textContent = paused ? '계속하기' : '일시정지'; setStatus(paused ? '일시정지됨' : '게임 진행 중'); }

  document.addEventListener('keydown', (event) => {
    const keyMap = { ArrowUp:'up', w:'up', W:'up', ArrowDown:'down', s:'down', S:'down', ArrowLeft:'left', a:'left', A:'left', ArrowRight:'right', d:'right', D:'right' };
    if (keyMap[event.key]) { event.preventDefault(); setDirection(keyMap[event.key]); }
    if (event.key === ' ' && running) { event.preventDefault(); togglePause(); }
    if (event.key === 'Enter' && !running) startGame();
  });
  document.querySelectorAll('[data-direction]').forEach((button) => { button.addEventListener('pointerdown', () => setDirection(button.dataset.direction)); });
  startButton.addEventListener('click', startGame); pauseButton.addEventListener('click', togglePause); restartButton.addEventListener('click', startGame);
  resetState();
})();
