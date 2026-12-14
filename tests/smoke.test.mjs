import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {frequencyFactors, processes, demoState} from '../src/knowledge.js';

function createBrowserHarness(existingStorage = new Map()) {
  const listeners = {};
  const profileValues = {};
  const detailSections = [];
  const notices = [];
  let printCalls = 0;
  const root = {
    innerHTML: '',
    addEventListener(type, handler) { listeners[type] = handler; }
  };
  const localStorage = {
    getItem(key) { return existingStorage.get(key) ?? null; },
    setItem(key, value) { existingStorage.set(key, value); },
    removeItem(key) { existingStorage.delete(key); }
  };
  const document = {
    querySelector(selector) {
      if(selector === '#app')return root;
      if(selector === '#profile')return {reportValidity: () => true};
      return null;
    },
    querySelectorAll(selector) { return selector === '[data-detail]' ? detailSections : []; },
    createElement() { return {className: '', textContent: '', remove() {}}; },
    body: {append(node) { notices.push(node.textContent); }}
  };
  const knowledge = fs.readFileSync(new URL('../src/knowledge.js', import.meta.url), 'utf8')
    .replaceAll('export const ', 'const ');
  const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8')
    .replace("import {processes,frequencyFactors,demoState} from './knowledge.js';\n\n", '');
  vm.runInNewContext(`${knowledge}\n${app}`, {
    document,
    localStorage,
    structuredClone,
    setTimeout,
    clearTimeout,
    confirm: () => true,
    window: {print() { printCalls += 1; }},
    FormData: class {
      *[Symbol.iterator]() { yield* Object.entries(profileValues); }
    }
  });
  return {
    listeners,
    root,
    storage: existingStorage,
    profileValues,
    detailSections,
    notices,
    get printCalls() { return printCalls; }
  };
}

function clickAction(handler, action) {
  handler({target: {closest: selector => selector === '[data-action]' ? {dataset: {action}} : null}});
}

test('all process identifiers are unique', () => {
  assert.equal(new Set(processes.map(({id}) => id)).size, processes.length);
});

test('demo processes exist in the knowledge base', () => {
  const known = new Set(processes.map(({id}) => id));
  demoState.selected.forEach(id => assert.ok(known.has(id), `Unknown demo process: ${id}`));
});

test('monthly workload formula uses documented factors', () => {
  const hours = 12 * frequencyFactors.day * 8 / 60;
  assert.equal(hours, 35.2);
  assert.equal(Math.round(hours * 700), 24640);
});

test('standalone build contains the full app without local dependencies', () => {
  const html = fs.readFileSync(new URL('../outputs/auditor-standalone.html', import.meta.url), 'utf8');
  assert.match(html, /<style>[\s\S]+<\/style>/);
  assert.match(html, /<script>[\s\S]+<\/script>/);
  assert.doesNotMatch(html, /src="\.\/src\//);
  assert.doesNotMatch(html, /href="\.\/styles\.css"/);
  assert.match(html, /Шаг \$\{Math\.min\(state\.step,4\)\} из 4/);
});

test('draft answers survive a page reload before moving to the next step', () => {
  const first = createBrowserHarness();
  clickAction(first.listeners.click, 'start');
  first.listeners.input({target: {
    name: 'sphere',
    value: 'Студия теста',
    closest: selector => selector === '#profile'
  }});
  const reloaded = createBrowserHarness(first.storage);
  assert.match(reloaded.root.innerHTML, /Студия теста/);
  assert.match(reloaded.root.innerHTML, /Шаг 1 из 4/);
});

test('demo mode returns to the saved user audit', () => {
  const browser = createBrowserHarness();
  clickAction(browser.listeners.click, 'start');
  browser.listeners.input({target: {
    name: 'sphere',
    value: 'Мой бизнес',
    closest: selector => selector === '#profile'
  }});
  clickAction(browser.listeners.click, 'demo');
  assert.match(browser.root.innerHTML, /Вымышленные демо-данные/);
  clickAction(browser.listeners.click, 'demo');
  assert.match(browser.root.innerHTML, /Мой бизнес/);
  assert.match(browser.root.innerHTML, /Шаг 1 из 4/);
});

test('a complete audit reaches the report and shows the documented calculation', () => {
  const browser = createBrowserHarness();
  Object.assign(browser.profileValues, {
    sphere: 'Тестовая студия',
    team: '4',
    tools: 'Таблицы',
    hourly: '700',
    goal: 'Сократить ручную работу'
  });
  clickAction(browser.listeners.click, 'start');
  clickAction(browser.listeners.click, 'next');
  browser.listeners.change({target: {
    checked: true,
    dataset: {process: 'leads'},
    matches: selector => selector === '[data-process]',
    closest: () => null
  }});
  clickAction(browser.listeners.click, 'next');
  browser.detailSections.push({
    dataset: {detail: 'leads'},
    querySelectorAll: () => [
      {name: 'frequency', value: 'day'},
      {name: 'count', value: '12'},
      {name: 'minutes', value: '8'},
      {name: 'structured', value: 'yes'},
      {name: 'repetitive', value: 'yes'},
      {name: 'errors', value: 'Долгий ответ'}
    ]
  });
  clickAction(browser.listeners.click, 'next');
  assert.match(browser.root.innerHTML, /Тестовая студия/);
  assert.match(browser.root.innerHTML, /35\.2 ч/);
  assert.match(browser.root.innerHTML, /24(?:\s|&nbsp;|\u00a0)640 ₽/);
  assert.match(browser.root.innerHTML, /Рассмотреть в первую очередь/);
  clickAction(browser.listeners.click, 'print');
  assert.equal(browser.printCalls, 1);
  clickAction(browser.listeners.click, 'back');
  assert.match(browser.root.innerHTML, /Как процессы устроены сейчас/);
});

test('selection validation and reset work as expected', () => {
  const browser = createBrowserHarness();
  Object.assign(browser.profileValues, {sphere: 'Тест'});
  clickAction(browser.listeners.click, 'start');
  clickAction(browser.listeners.click, 'next');
  clickAction(browser.listeners.click, 'next');
  assert.deepEqual(browser.notices, ['Выберите хотя бы один процесс']);
  assert.match(browser.root.innerHTML, /Выберите процессы для анализа/);
  clickAction(browser.listeners.click, 'reset');
  assert.match(browser.root.innerHTML, /Начать аудит/);
  assert.doesNotMatch(browser.root.innerHTML, /value="Тест"/);
});
