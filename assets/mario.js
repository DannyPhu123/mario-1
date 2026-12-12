/* mario.js */
// Starts everything.

function Mario1() {
  var time_start = Date.now();
  
  // Thanks, Obama...
  ensureLocalStorage();
  
  // I keep this cute little mini-library for some handy functions
  TonedJS(true);
  
  // It's useful to keep references to the body
  window.body = document.body;
  window.bodystyle = body.style;
  
  // Know when to shut up
  window.verbosity = {Maps: false,
                      Sounds: false,
                      };
  
  window.requestAnimationFrame = window.requestAnimationFrame
                           || window.mozRequestAnimationFrame
                           || window.webkitRequestAnimationFrame
                           || window.msRequestAnimationFrame
                           || function(func) { setTimeout(func, timer); };
  window.cancelAnimationFrame = window.cancelAnimationFrame
                           || window.webkitCancelRequestAnimationFrame
                           || window.mozCancelRequestAnimationFrame
                           || window.oCancelRequestAnimationFrame
                           || window.msCancelRequestAnimationFrame
                           || clearTimeout;

  window.Uint8ClampedArray = window.Uint8ClampedArray
                          || window.Uint8Array
                          || Array;

  // Resetting everything may take a while
  resetMeasurements();
  resetLibrary();
  resetEvents();
  resetCanvas();
  resetMaps();
  resetScenery();
  resetTriggers();
  resetSeed();
  resetSounds();

  try { window.luigi = (localStorage && localStorage.luigi == "true"); }
  catch (err) { window.luigi = false; }

  // With that all set, set the map to World11.
  window.gameon = true;
  setMap(1,1);

  // Open on the start menu, like the original game's title screen:
  // SELECT chooses 1 or 2 players, PAUSE/JUMP starts (see triggers.js).
  if(window.showStartMenu) showStartMenu();

  // Startup finished: take the loading note off the screen.
  var loading = document.getElementById("mario1-loading");
  if (loading && loading.parentNode) loading.parentNode.removeChild(loading);

  log("It took " + (Date.now() - time_start) + " milliseconds to start.");
}

// To do: add in a real polyfill
// Mario 1: never throw here. On iOS (WKWebView / sandboxed frame)
// localStorage access can throw a SecurityError; a throw here used to
// abort Mario1() before anything was drawn (black screen). Install an
// in-memory stand-in when the real one is unusable, and carry on.
function ensureLocalStorage() {
  try {
    window.localStorage.getItem("__mario1_probe__");
    return;
  } catch (err) { /* fall through to the stub */ }
  var store = {};
  var stub = {
    getItem: function (k) { return (k in store) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; },
    clear: function () { store = {}; }
  };
  try {
    Object.defineProperty(window, "localStorage", { value: stub, configurable: true, writable: true });
  } catch (err2) {
    try { window.localStorage = stub; } catch (err3) { /* the wrapped reads below cope */ }
  }
}

/* Basic reset operations */
function resetMeasurements() {
  resetUnitsize(computeUnitsize());
  resetTimer(1000 / 60);
  
  window.jumplev1 = 32;
  window.jumplev2 = 64;
  window.ceillev  = 88; // The floor is 88 spaces (11 blocks) below the yloc = 0 level
  window.ceilmax  = 104; // The floor is 104 spaces (13 blocks) below the top of the screen (yloc = -16)
  window.castlev  = -48;
  window.paused   = true;
  
  resetGameScreen();
  if(!window.parentwindow) window.parentwindow = false;
}

// The play view is a fixed 160x120-unit window (20x15 tiles) on
// desktop/tablet-sized screens, instead of however wide and tall the
// browser window happens to be. The old full-window view showed
// ~30-45 tiles across on a desktop and left the floor pattern
// filling the whole lower half of the screen (the floor surface sits
// 104 units down, so a 120-unit view leaves exactly two tiles of
// ground below it, like the original game). The host page gives
// portrait phones a 620px-wide virtual window; that view is already
// ~19x15 tiles, so it is kept as-is with the touch controls below.
//
// The canvas backing store is displayed with square pixels: its
// CSS width and height always keep the backing store's own ratio,
// fitted into the window ("contain") with one single scale for both
// axes at every window size. No pixel-aspect factor is applied, so
// an 8x8 ground tile stays square and Mario keeps the proportions
// he has in the backing store, wide or narrow window alike.
//
// Unitsize must stay EVEN: the sprite painter expands sprites
// pixel-by-pixel by scale = unitsize / 2, and a fractional scale
// shears every sprite into stripes.

function computeUnitsize() {
  var w = window.innerWidth || 0,
      h = window.innerHeight || 0;
  if(w <= 700) return 4;
  var fit = Math.min(w / 160, h / 120),
      unitsize = Math.floor(fit / 2) * 2;
  if(unitsize < 2) unitsize = 2;
  if(unitsize > 8) unitsize = 8;
  return unitsize;
}

// Logical pixel size of the play view, decided once at startup (the
// sprite library is parsed at the startup unitsize, so the logical
// view never changes afterwards; resizing only rescales the canvas,
// see layoutGameView). Narrow windows always get the same 4:3 logical
// view, even when the window itself is short: layoutGameView scales
// it down to fit instead of cropping the floor off the bottom.
function computeGameViewSize() {
  var w = window.innerWidth || 620;
  if(w <= 700)
    return { width: w, height: Math.round(w * 3 / 4) };
  return { width: 160 * unitsize, height: 120 * unitsize };
}
function gameViewWidth() {
  return window.viewPixelWidth || window.innerWidth || 620;
}
function gameViewHeight() {
  if(window.viewPixelHeight) return window.viewPixelHeight;
  var w = window.innerWidth || 620;
  if(w <= 700) return Math.round(w * 3 / 4);
  return 120 * (window.unitsize || 4);
}

// Fit the logical view into the current window with square pixels:
// one contain scale for both axes, centered, and move the HUD and
// any floating texts with that same scale. On a tall portrait
// phone the view stays at the top and the strip below stays black
// for touch controls.
function layoutGameView() {
  if(!window.viewPixelWidth || !window.viewPixelHeight) return;
  // On touch devices reserve a strip below the playfield for the
  // NES-style touch controls (big D-pad left, SELECT/PAUSE/FULL
  // centre, FIRE/AUTO FIRE/JUMP right), so the buttons never
  // overlap the field or cover the HUD, in portrait or
  // landscape — turning the phone sideways moves the controls
  // into this strip instead of over the game frame. The strip
  // matches the control sizes in mario.css: the tallest control
  // is the D-pad circle (26vmin in portrait, raised 52px above
  // the SELECT/PAUSE/FULL row; 29vmin in landscape), plus its
  // bottom offset and a margin.
  var touch = document.body && document.body.classList &&
              document.body.classList.contains("touch"),
      landscape = window.innerWidth > window.innerHeight,
      vmin = Math.min(window.innerWidth, window.innerHeight),
      strip = touch ? Math.round(landscape ?
                Math.min(29 * vmin / 100, 132) + 22 :
                Math.min(26 * vmin / 100, 168) + 68) : 0,
      availHeight = Math.max(120, window.innerHeight - strip);
  var scale = Math.min(window.innerWidth / viewPixelWidth,
                       availHeight / viewPixelHeight);
  if(scale > 2) scale = 2;
  if(!(scale > 0)) scale = 1;
  window.viewScale = scale;
  window.viewScaleX = scale;
  window.viewScaleY = scale;
  window.viewOffsetX = Math.max(0, (window.innerWidth - viewPixelWidth * scale) / 2);
  window.viewOffsetY = touch ? 0 :
    Math.max(0, (window.innerHeight - viewPixelHeight * scale) / 2);
  if(window.innerHeight > viewPixelHeight * scale * 1.8)
    window.viewOffsetY = 0;
  if(window.canvas) {
    canvas.style.left = viewOffsetX + "px";
    canvas.style.top = viewOffsetY + "px";
    canvas.style.width = (viewPixelWidth * scale) + "px";
    canvas.style.height = (viewPixelHeight * scale) + "px";
  }
  if(window.data && data.display) {
    data.display.style.left = viewOffsetX + "px";
    data.display.style.top = viewOffsetY + "px";
    data.display.style.width = viewPixelWidth + "px";
    data.display.style.transformOrigin = "0 0";
    data.display.style.transform = "scale(" + scale + "," + scale + ")";
  }
  if(window.texts)
    for(var i = 0; i < texts.length; ++i)
      positionTextElement(texts[i]);
}

// A floating text element stores its logical (view) coordinates in
// .left/.top; its on-screen position follows the view layout, with
// the same single square-pixel scale as the canvas.
function positionTextElement(element) {
  if(!element || !element.style) return;
  var scale = window.viewScale || 1;
  element.style.marginLeft = ((window.viewOffsetX || 0) + (element.left || 0) * scale) + "px";
  element.style.marginTop = ((window.viewOffsetY || 0) + (element.top || 0) * scale) + "px";
  element.style.transformOrigin = "0 0";
  element.style.transform = "scale(" + scale + "," + scale + ")";
}

function resetUnitsize(num) {
  window.unitsize = num;
  for(var i = 2; i <= 64; ++i) {
    window["unitsizet" + i] = unitsize * i;
    window["unitsized" + i] = unitsize / i;
  }
  window.scale = unitsized2; // Typically 2
  window.gravity = round(12 * unitsize) / 100; // Typically .48
}

function resetTimer(num) {
  num = roundDigit(num, .001);
  window.timer = window.timernorm = num;
  window.timert2 = num * 2;
  window.timerd2 = num / 2;
  window.fps = window.fps_target = roundDigit(1000 / num, .001);
  window.time_prev = Date.now();
}

function resetGameScreen() {
  var size = computeGameViewSize();
  window.viewPixelWidth = size.width;
  window.viewPixelHeight = size.height;
  window.viewScale = 1;
  window.viewScaleX = 1;
  window.viewScaleY = 1;
  window.viewOffsetX = window.viewOffsetY = 0;
  window.cameraMaxLeft = 0;
  window.gamescreen = new getGameScreen();
  layoutGameView();
}
function getGameScreen() {
  resetGameScreenPosition(this);
  // Middlex is static and only used for scrolling to the right
  this.middlex = (this.left + this.right) / 2;
  // this.middlex = (this.left + this.right) / 3;
  
  // This is the bottom of the screen - water, pipes, etc. go until here
  window.botmax = this.height - ceilmax;
  if(botmax < unitsize) {
    // Mario 1: never wipe the page here. On a short / landscape phone
    // screen this used to replace the whole body (canvas included)
    // with a warning, leaving a dead page. Clamp and carry on instead.
    window.botmax = unitsize;
  }
  
  // The distance at which Things die from falling
  this.deathheight = this.bottom + 48;
}
function resetGameScreenPosition(me) {
  me = me || window.gamescreen;
  me.left = me.top = 0;
  me.bottom = gameViewHeight();
  me.right = gameViewWidth();
  me.height = gameViewHeight() / unitsize;
  me.width = gameViewWidth() / unitsize;
  me.unitheight = gameViewHeight();
  me.unitwidth = gameViewWidth();
  // Middlex is in logical view coordinates (things are
  // view-relative), so it follows the fixed view width.
  if(me.middlex !== undefined) me.middlex = me.right / 2;
}

// Events are done with TimeHandlr.js
// This helps make timing obey pauses, and makes class cycles much easier
function resetEvents() {
  window.TimeHandler = new TimeHandlr({
    onSpriteCycleStart: "onadding",
    doSpriteCycleStart: "placed",
    cycleCheckValidity: "alive",
    timingDefault: 9
  });
}

// Sounds are done with AudioPlayr.js
function resetSounds() {
  window.sounds = {};
  window.theme = false;
  try { window.muted = (localStorage && localStorage.muted == "true"); }
  catch (err) { window.muted = false; }
  
  window.AudioPlayer = new AudioPlayr({
    directory: "Sounds",
    getVolumeLocal: function() { return .49; },
    getThemeDefault: function() { return area.theme; }, 
    library: {
      Sounds: [
        "Bowser Falls",
        "Bowser Fires",
        "Break Block",
        "Bump",
        "Coin",
        "Ending",
        "Fireball",
        "Firework",
        "Flagpole",
        "Gain Life",
        "Game Over 2",
        "Game Over",
        "Hurry",
        "Into the Tunnel",
        "Jump Small",
        "Jump Super",
        "Kick",
        "Level Complete",
        "Player Dies",
        "Pause",
        "Pipe",
        "Power Down",
        "Powerup Appears",
        "Powerup",
        "Stage Clear",
        "Vine Emerging",
        "World Clear",
        "You Dead"
      ],
      Themes: [
        "Castle",
        "Overworld",
        "Underwater",
        "Underworld",
        "Star",
        "Sky",
        "Hurry Castle",
        "Hurry Overworld",
        "Hurry Underwater",
        "Hurry Underworld",
        "Hurry Star",
        "Hurry Sky"
      ]
    }
  });
}

// Quadrants are done with QuadsKeepr.js
// This starts off with 7 cols and 6 rows (each has 1 on each side for padding)
function resetQuadrants() {
  window.QuadsKeeper = new QuadsKeepr({
    num_rows: 5,
    num_cols: 6,
    screen_width: gameViewWidth(),
    screen_height: gameViewHeight(),
    tolerance: unitsized2,
    onUpdate: spawnMap,
    onCollide: false
  });
}

// Variables regarding the state of the game
// This is called in setMap to reset everything
function resetGameState(nocount) {
  // HTML is reset here
  clearAllTimeouts();
  // Also reset data
  resetData();
  window.nokeys = window.spawning = window.spawnon =
    window.notime = window.editing = window.qcount = window.lastscroll = 0;
  window.paused = window.gameon = window.speed = 1;
  // Shifting location shouldn't wipe the gamecount (for key histories)
  if(!nocount) window.gamecount = 0;
  // And quadrants
  resetQuadrants();
  // Keep a history of pressed keys
  window.gamehistory = [];
  // Clear audio
  AudioPlayer.pause();
}

function scrollWindow(x, y, allowBack) {
  x = x || 0; y = y || 0;
  // The camera never scrolls back to the left during play, like
  // the original game. Only an explicit teleport (a respawn onto
  // safe ground, entering an area, the editor) may move it back;
  // a teleport also resets the furthest point reached, which
  // ordinary scrolling may never go behind again.
  if(x < 0 && !allowBack && !window.playediting) x = 0;
  if(!allowBack && !window.playediting &&
     window.cameraMaxLeft != null &&
     gamescreen.left + x < window.cameraMaxLeft)
    x = window.cameraMaxLeft - gamescreen.left;
  var xinv = -x, yinv = -y;

  gamescreen.left += x; gamescreen.right += x;
  if(allowBack || window.playediting ||
     window.cameraMaxLeft == null ||
     gamescreen.left > window.cameraMaxLeft)
    window.cameraMaxLeft = gamescreen.left;
  gamescreen.top += y; gamescreen.bottom += y;
  
  shiftAll(characters, xinv, yinv);
  shiftAll(solids, xinv, yinv);
  shiftAll(scenery, xinv, yinv);
  shiftAll(QuadsKeeper.getQuadrants(), xinv, yinv);
  shiftElements(texts, xinv, yinv);
  QuadsKeeper.updateQuadrants(xinv);
  
  if(window.playediting) scrollEditor(x, y);
}
function shiftAll(stuff, x, y) {
  for(var i = stuff.length - 1; i >= 0; --i)
      shiftBoth(stuff[i], x, y);
}
function shiftElements(stuff, x, y) {
  for(var i = stuff.length - 1, elem; i >= 0; --i) {
    elem = stuff[i];
    elem.left = (elem.left || 0) + x;
    elem.top = (elem.top || 0) + y;
    positionTextElement(elem);
  }
}

// Similar to scrollWindow, but saves the player's x-loc
function scrollPlayer(x, y, see) {
  var saveleft = player.left,
      savetop = player.top;
  y = y || 0;
  scrollWindow(x, y, true);
  setLeft(player, saveleft, see);
  setTop(player, savetop + y * unitsize, see);
  QuadsKeeper.updateQuadrants();
}

// Calls log if window.verbosity has the type enabled
function mlog(type) {
  if(verbosity[type]) {
    log.apply(console, arguments);
  }
}
