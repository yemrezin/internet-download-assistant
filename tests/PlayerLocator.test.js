import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Load PlayerLocator by defining minimal DOM mock
class MockElement {
  constructor(tag, classes = '', id = '') {
    this.tagName = tag.toUpperCase();
    this.className = classes;
    this.id = id;
    this.parentElement = null;
    this.children = [];
    this.isConnected = true;
    this._rect = { top: 100, left: 100, right: 900, bottom: 600, width: 800, height: 500 };
    this.offsetWidth = 800;
    this.offsetHeight = 500;
  }

  getBoundingClientRect() {
    return this._rect;
  }

  closest(selector) {
    let curr = this;
    const selectors = selector.split(',').map((s) => s.trim().toLowerCase());
    while (curr) {
      for (const sel of selectors) {
        if (sel.startsWith('.') && curr.className.toLowerCase().includes(sel.slice(1))) return curr;
        if (sel.startsWith('#') && curr.id.toLowerCase() === sel.slice(1)) return curr;
        if (sel.startsWith('[class*=') && curr.className.toLowerCase().includes(sel.slice(9, -2))) return curr;
      }
      curr = curr.parentElement;
    }
    return null;
  }

  querySelector() {
    return null;
  }

  classList = {
    contains: (cls) => this.className.includes(cls)
  };
}

globalThis.document = {
  fullscreenElement: null,
  body: new MockElement('body'),
  documentElement: new MockElement('html'),
  querySelector: () => null
};

globalThis.window = {
  getComputedStyle: () => ({ position: 'relative' }),
  scrollY: 0,
  scrollX: 0,
  innerWidth: 1920
};

globalThis.location = { hostname: 'youtube.com' };

const scriptCode = fs.readFileSync('content/modules/PlayerLocator.js', 'utf8');
vm.runInThisContext(scriptCode);
const PlayerLocator = globalThis.window.PlayerLocator;

test('PlayerLocator correctly recognizes YouTube movie_player wrapper', () => {
  globalThis.location = { hostname: 'youtube.com' };
  const ytPlayer = new MockElement('div', 'html5-video-player', 'movie_player');
  const ytVideo = new MockElement('video', 'video-stream html5-main-video');
  ytVideo.parentElement = ytPlayer;

  const found = PlayerLocator.locatePlayerContainer(ytVideo);
  assert.equal(found, ytPlayer, 'Must locate YouTube #movie_player');
});

test('PlayerLocator correctly ignores YouTube thumbnail hover previews', () => {
  globalThis.location = { hostname: 'youtube.com' };
  const thumb = new MockElement('div', 'ytd-thumbnail');
  const hoverVideo = new MockElement('video');
  hoverVideo.parentElement = thumb;

  const found = PlayerLocator.locatePlayerContainer(hoverVideo);
  assert.equal(found, null, 'Must ignore YouTube hover previews');
});

test('PlayerLocator locates VideoJS, Plyr, and other framework wrappers', () => {
  globalThis.location = { hostname: 'vidsite.com' };
  const vjsWrapper = new MockElement('div', 'video-js vjs-default-skin');
  vjsWrapper.offsetWidth = 800;
  vjsWrapper.offsetHeight = 450;

  const video = new MockElement('video');
  video.parentElement = vjsWrapper;

  const found = PlayerLocator.locatePlayerContainer(video);
  assert.equal(found, vjsWrapper, 'Must locate VideoJS wrapper');
});

test('PlayerLocator calculates safe coordinates within window bounds', () => {
  const container = new MockElement('div');
  container._rect = { top: 50, left: 100, right: 1200, bottom: 650, width: 1100, height: 600 };

  const coords = PlayerLocator.calculateSafeCoordinates(container, 180);
  assert.equal(coords.top >= 10, true);
  assert.equal(coords.left <= 1920 - 180, true);
});
