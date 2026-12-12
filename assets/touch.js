/* touch.js — Touch controls for Mario 1 (phones) + fullscreen resize.
 * D-pad (left/right/up/down) and buttons FIRE / AUTO FIRE / JUMP / FULL,
 * plus SELECT and PAUSE. Buttons call the same global keydown()/keyup()
 * handlers as the keyboard, so touch and keyboard play the same game.
 *
 * Multi-touch: every finger is tracked by its touch identifier, per
 * button. A finger only ever presses/releases the button it landed on,
 * so holding JUMP with one finger and tapping or holding FIRE with
 * another both register — the old one-listener-per-button version lost
 * the second finger's presses.
 */

(function() {
  // Show touch controls only on touch devices; desktops keep the keyboard.
  var isTouch = ("ontouchstart" in window) || (navigator.maxTouchPoints > 0);
  if(isTouch) document.body.classList.add("touch");

  // Bind a hold button: press down starts the action, release stops it.
  // Each active touch identifier is tracked separately; the action only
  // stops when the last finger holding this button lifts.
  function bindHold(id, down, up) {
    var el = document.getElementById(id);
    if(!el) return;
    var touches = {}; // touch identifier -> true
    var active = 0;
    function press() {
      active++;
      if(active === 1) down();
    }
    function release() {
      if(active > 0) active--;
      if(active === 0 && up) up();
    }
    el.addEventListener("touchstart", function(e) {
      e.preventDefault();
      for(var i = 0; i < e.changedTouches.length; ++i) {
        var t = e.changedTouches[i];
        if(!touches[t.identifier]) {
          touches[t.identifier] = true;
          press();
        }
      }
    }, {passive: false});
    function endTouch(e) {
      var found = false;
      for(var i = 0; i < e.changedTouches.length; ++i) {
        var t = e.changedTouches[i];
        if(touches[t.identifier]) {
          delete touches[t.identifier];
          found = true;
          release();
        }
      }
      // Only swallow the event if it actually ended one of this
      // button's touches; other fingers keep their own buttons.
      if(found) e.preventDefault();
    }
    el.addEventListener("touchend", endTouch, {passive: false});
    el.addEventListener("touchcancel", endTouch, {passive: false});
    // Mouse fallback (desktop testing; buttons are hidden there anyway).
    var mouseHeld = false;
    el.addEventListener("mousedown", function(e) {
      e.preventDefault();
      if(!mouseHeld) { mouseHeld = true; press(); }
    });
    el.addEventListener("mouseup", function(e) {
      e.preventDefault();
      if(mouseHeld) { mouseHeld = false; release(); }
    });
    el.addEventListener("mouseleave", function() {
      if(mouseHeld) { mouseHeld = false; release(); }
    });
  }

  // Bind a tap button: one tap toggles the action.
  function bindTap(id, fn) {
    var el = document.getElementById(id);
    if(!el) return;
    if(isTouch) {
      el.addEventListener("touchstart", function(e) { e.preventDefault(); fn(); }, {passive: false});
    } else {
      el.addEventListener("click", function(e) { e.preventDefault(); fn(); });
    }
  }

  // Round D-pad: one big circular pad. The finger steers by its
  // direction from the pad's center and can slide around the circle
  // to change direction without lifting, like a gamepad stick. Eight
  // sectors: the four main directions plus diagonals, so right+down
  // (run, then crouch-slide) and right+up (run and jump) work with a
  // single finger. Directions use the game's own DPAD codes.
  (function() {
    var pad = document.getElementById("dpad"),
        stick = document.getElementById("dpad-stick");
    if(!pad) return;
    var CODES = { left: "DPAD_LEFT", right: "DPAD_RIGHT", up: "DPAD_UP", down: "DPAD_DOWN" },
        pressed = { left: false, right: false, up: false, down: false },
        owner = null; // touch identifier steering the pad
    function setDir(dir, on) {
      if(pressed[dir] == on) return;
      pressed[dir] = on;
      if(on) keydown(CODES[dir]);
      else keyup(CODES[dir]);
    }
    function releaseAll() {
      for(var dir in pressed) setDir(dir, false);
      if(stick) stick.style.transform = "";
    }
    function steer(x, y) {
      var rect = pad.getBoundingClientRect(),
          dx = x - (rect.left + rect.width / 2),
          dy = y - (rect.top + rect.height / 2),
          dist = Math.sqrt(dx * dx + dy * dy),
          max = rect.width / 2;
      // The knob follows the finger, clamped inside the pad. The
      // travel limit follows the knob's own size, so it stays
      // proportional when the pad shrinks (portrait/landscape).
      if(stick && dist > 0) {
        var travel = Math.max(0, max - stick.offsetWidth / 2 - 4),
            cl = dist > travel ? travel / dist : 1;
        stick.style.transform = "translate(" + (dx * cl) + "px," + (dy * cl) + "px)";
      }
      // Dead zone in the middle: no direction. Kept small so a
      // direction engages with a short slide on the compact pad.
      if(dist < max * 0.22) { releaseAll(); return; }
      var sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
      setDir("right", sector == 0 || sector == 1 || sector == -1);
      setDir("down",  sector == 1 || sector == 2 || sector == 3);
      setDir("left",  sector == 3 || sector == 4 || sector == -3 || sector == -4);
      setDir("up",    sector == -1 || sector == -2 || sector == -3);
    }
    pad.addEventListener("touchstart", function(e) {
      e.preventDefault();
      if(owner !== null) return;
      var t = e.changedTouches[0];
      owner = t.identifier;
      steer(t.clientX, t.clientY);
    }, {passive: false});
    pad.addEventListener("touchmove", function(e) {
      for(var i = 0; i < e.changedTouches.length; ++i) {
        if(e.changedTouches[i].identifier == owner) {
          e.preventDefault();
          steer(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
        }
      }
    }, {passive: false});
    function endPad(e) {
      for(var i = 0; i < e.changedTouches.length; ++i) {
        if(e.changedTouches[i].identifier == owner) {
          owner = null;
          releaseAll();
        }
      }
    }
    pad.addEventListener("touchend", endPad);
    pad.addEventListener("touchcancel", endPad);
    // Mouse fallback (desktop testing; the pad is hidden there anyway).
    var mouseDown = false;
    pad.addEventListener("mousedown", function(e) { e.preventDefault(); mouseDown = true; steer(e.clientX, e.clientY); });
    pad.addEventListener("mousemove", function(e) { if(mouseDown) steer(e.clientX, e.clientY); });
    pad.addEventListener("mouseup", function() { mouseDown = false; releaseAll(); });
    pad.addEventListener("mouseleave", function() { if(mouseDown) { mouseDown = false; releaseAll(); } });
  })();

  // JUMP (Space = 32).
  bindHold("btn-jump",  function() { keydown(32); },           function() { keyup(32); });
  // FIRE (F = 70): tap throws one fireball, hold runs (same as the F key).
  // sprint_held is set directly as well as through the key handler, so
  // a held FIRE keeps Mario sprinting even if the key event itself is
  // swallowed (upkeep re-asserts the sprint key while it is held).
  bindHold("btn-fire",  function() { window.sprint_held = true; keydown(70); },
                        function() { keyup(70); window.sprint_held = false; if(window.player && player.keys && !window.autofire) player.keys.sprint = 0; });
  // AUTO FIRE (C): tap toggles continuous fire on/off.
  bindTap("btn-autofire", function() { toggleAutoFire(false); });
  // SELECT: chooses 1/2 players on the start menu; in a 1-player game
  // it swaps Mario/Luigi.
  bindTap("btn-select", function() { pressSelect(); });
  // PAUSE: starts the game from the start menu; in play it pauses and
  // resumes, like the P key.
  bindTap("btn-pause", function() { pressPause(); });
  // FULL: tap toggles fullscreen and tries to lock landscape, so the
  // game can be played wide. Every failure (e.g. iPhone Safari, which
  // has no element fullscreen) is swallowed quietly.
  bindTap("btn-full", toggleFullscreen);

  function toggleFullscreen() {
    var doc = document,
        el = doc.documentElement,
        fsEl = doc.fullscreenElement || doc.webkitFullscreenElement;
    try {
      if(fsEl) {
        var exit = doc.exitFullscreen || doc.webkitExitFullscreen;
        if(exit) exit.call(doc);
        return;
      }
      var req = el.requestFullscreen || el.webkitRequestFullscreen;
      if(!req) return;
      var result = req.call(el);
      if(result && result.catch) result.catch(function() {});
      // Once fullscreen, ask for landscape (Android Chrome honors this;
      // other browsers reject or ignore it — that is fine).
      setTimeout(function() {
        try {
          if(window.screen && screen.orientation && screen.orientation.lock) {
            var locked = screen.orientation.lock("landscape");
            if(locked && locked.catch) locked.catch(function() {});
          }
        } catch (e) {}
      }, 150);
    } catch (e) {}
  }

  // iOS Safari blocks all audio until a user gesture. The theme tries to
  // start at load (before any tap), so its play() gets rejected and the
  // game stays silent. Resume the player on the first real gesture (and
  // on later ones too, in case the first tap came before the theme was
  // even created): inside a gesture play() is allowed, so the theme
  // starts and later sounds work. Calling resume() while already playing
  // is a harmless no-op.
  function unlockAudio() {
    if(window.AudioPlayer) AudioPlayer.resume();
  }
  document.addEventListener("touchstart", unlockAudio, {passive: true});
  document.addEventListener("mousedown", unlockAudio);
  document.addEventListener("keydown", unlockAudio);

  // Keep the game filling the screen when the window changes size
  // (for example, rotating a phone). The canvas and the game screen
  // follow the new size, but the zoom (unitsize) NEVER changes after
  // startup: the sprite library is parsed once, at the startup zoom,
  // and re-applying a different zoom mid-game made every re-drawn
  // sprite come out sheared and striped (the "smeared tiles" bug —
  // it hit pipes, blocks, clouds and Mario/Luigi themselves whenever
  // the window width changed, e.g. on rotation or when the browser
  // chrome resized the frame). Keeping the startup zoom keeps every
  // sprite correct in both orientations.
  function resizeGameScreen() {
    // The logical view (and the canvas backing store) never changes
    // after startup: the sprite library is parsed at the startup
    // zoom. Resizing/rotating only rescales the canvas uniformly to
    // fit the new window, so sprites are never stretched and the
    // floor never floods the screen.
    if(typeof layoutGameView === "function") layoutGameView();
    if(window.refillCanvas && window.area) refillCanvas();
  }
  window.addEventListener("resize", resizeGameScreen);
  window.addEventListener("orientationchange", function() {
    setTimeout(resizeGameScreen, 300);
  });
  document.addEventListener("fullscreenchange", function() {
    setTimeout(resizeGameScreen, 100);
  });
  document.addEventListener("webkitfullscreenchange", function() {
    setTimeout(resizeGameScreen, 100);
  });
})();
