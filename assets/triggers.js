/* Triggers.js */
// Keeps track of triggers, which mainly consist of key presses,
// and messages, which would be from an index.html UI

function resetTriggers() {
  // Make the controls object
  window.controls = new Controls({
    left:   [37, 65,      "AXIS_LEFT", "DPAD_LEFT"],                     // a,     left
    right:  [39, 68,      "AXIS_RIGHT", "DPAD_RIGHT"],                   // d,     right
    up:     [38, 87, 32,  "FACE_1", "DPAD_UP", "LEFT_BOTTOM_SHOULDER"],  // w,     up
    down:   [40, 83,      "AXIS_DOWN", "DPAD_DOWN"],                     // s,     down
    sprint: [70,          "FACE_1"],                                     // f
    pause:  [80, 27,      "START_FORWARD"],                              // p,     esc
    select: [16],                                                        // shift
    autofire: [67],                                                      // c
    mute:   [77],                                                        // m
    q:      [81],                                                        // q
    l:      [76],                                                        // l
  });
  
  // Gamepad.js support for joysticks and controllers
  window.gamepad = new Gamepad();
  gamepad.bind(Gamepad.Event.BUTTON_DOWN, ControlsPipe("keydown", true));
  gamepad.bind(Gamepad.Event.BUTTON_UP, ControlsPipe("keyup", false));
  gamepad.bind(Gamepad.Event.AXIS_CHANGED, function(event) {
    var value = event.value,
        value_abs = abs(value);
    
    // Don't allow tremors
    if(value_abs < 0.1) return;
    
    // Depending on the axis used...
    switch(event.axis) {
      // Left stick, vertical
      case "LEFT_STICK_Y":
      case "RIGHT_STICK_Y":
        // If it actually has a direction, either go up or down
        if(value_abs > 0.5) {
          keydown(value > 0 ? "DPAD_DOWN" : "DPAD_UP");
        }
        // It doesn't have a direction, so they're both unpressed
        else {
          keyup("DPAD_UP");
          keyup("DPAD_DOWN");
        }
      break;
      // Left stick, horizontal
      case "LEFT_STICK_X":
      case "RIGHT_STICK_X":
        // If it actually has a direction, either go left or right
        if(value_abs > 0.5) {
          keydown(value < 0 ? "DPAD_LEFT" : "DPAD_RIGHT");
        }
        // It doesn't have a direction, so they're both unpressed
        else {
          keyup("DPAD_UP");
          keyup("DPAD_DOWN");
        }
      break;
    }
  });

  gamepad.init();

  // Set the key events on the body
  proliferate(body, {
      onkeydown: ControlsPipe("keydown", true),
      onkeyup: ControlsPipe("keyup", false),
      oncontextmenu: contextmenu,
      onmousedown: mousedown
    });
  
  // Set UI triggers
  setMessageTriggers();
}

// Hash table for onkeydown and onkeyup
function Controls(pipes, gamepadPipes) {
  // Pipes is a listing of which actions are piped to by which character codes
  this.pipes = pipes;

  // Actions are piped to the corresponding keydown or keyup via the corresponding ControlsPipe
  var keydown = this.keydown = {
    // Left
    left: function(keys) {
      keys.run = -1;
      keys.left_down = true;
    },
    // Right
    right: function(keys) {
      keys.run = 1;
      keys.right_down = true; // independent of changes to player.keys.run
    },
    // Up / Jump
    up: function(keys) {
      keys.up = true;
      if(player.canjump &&/* !player.crouching &&*/ (player.resting || map.underwater)) {
        keys.jump = 1;
        player.canjump = keys.jumplev = 0;
        // To do: can player make a jumping sound during the spring, and during the pipe cutscenes?
        AudioPlayer.play(player.power > 1 ? "Jump Super" : "Jump Small");
        if(map.underwater) setTimeout(function() {
          player.jumping = keys.jump = false;
        }, timer * 14);
      }
    },
    // Down / Crouch
    down: function(keys) {
      keys.crouch = true;
    },
    // Sprint / Fire
    sprint: function(keys) {
      window.sprint_held = true;
      if(player.power == 3 && keys.sprint == 0 && !keys.crouch)
        player.fire();
      keys.sprint = 1;
    },
    // Select (Shift key / SELECT button): chooses on the start menu;
    // during a 1-player game it swaps Mario/Luigi, like the L key.
    select: function(keys) {
      pressSelect();
    },
    // Auto fire toggle (C key / AUTO FIRE button)
    autofire: function(keys) {
      toggleAutoFire(true);
    },
    // Pause (shows the pause panel: RESUME / CHEAT). It is a toggle:
    // pressing P/Esc again resumes. Releasing the key must NOT
    // resume — that used to unpause the game behind the pause/cheat
    // panels as soon as the player let go of P, so Auto Fire kept
    // playing and scoring while the panel was open.
    pause: function(keys) {
      handlePauseKey();
    },
    // Mute / Unmute
    mute: function(keys) {
      AudioPlayer.toggleMute();
    },
    // qqqqqqq
    q: function(keys) {
      if(++qcount > 28) maxlulz();
      switch(qcount) {
        case 7: lulz(); break;
        case 14: superlulz(); break;
        case 21: hyperlulz(); break;
      }
    },
    l: function(keys) {
      toggleLuigi();
    }
  };
  var keyup = this.keyup = {
    // Left (releasing it while right is still held resumes right
    // at once, instead of Mario braking to a stop first)
    left: function(keys) {
      keys.left_down = false;
      keys.run = keys.right_down ? 1 : 0;
    },
    // Right (same, mirrored)
    right: function(keys) {
      keys.right_down = false;
      keys.run = keys.left_down ? -1 : 0;
    },
    // Up
    up: function(keys) {
      if(!map.underwater) keys.jump = keys.up = 0;
      player.canjump = true;
    },
    // Down
    down: function(keys) {
      keys.crouch = 0;
      removeCrouch();
    },
    // Spring
    sprint: function(keys) {
      window.sprint_held = false;
      // AUTO FIRE holds the run key itself: letting go of the physical
      // FIRE input must not cancel the sprint while it is switched on.
      if(window.autofire) return;
      keys.sprint = 0;
    },
    // Select key release (nothing to undo)
    select: function(keys) {},
    // Auto fire key release (resets the press guard so holding C can't re-toggle)
    autofire: function(keys) {
      window.autofire_pressed = false;
    },
    // Pause release: nothing to undo (pause is a toggle, above).
    pause: function(keys) {},
  }

  var tag, codes, code, i;
  // Map each character code in pipes to the corresponding key event
  // For each tag ("up", "down"...)
  for(tag in pipes) {
    // For each array of character codes, like 38 (up) or 40 (down)
    codes = pipes[tag];
    for(i in codes) {
      code = codes[i];
      // That code redirects to the equivalent tag (38 -> "up")
      keydown[code] = keydown[tag];
      keyup[code] = keyup[tag];
    }
  }
}

// Generates a pipe to the given name
// For example, ControlsPipe("keydown") pipes to Controls.keydown
function ControlsPipe(name, strict) {
  var responses = controls[name];
  return function(event) {
    // Allow this to be used as keyup(37) or keyup({which: 37})
    if(typeof(event) != "number" || event.which || event.control)
      event = event.which || event.control;

    // The pause key toggles even while paused (to resume, or to
    // close the cheat panel); every other key stays blocked.
    if(name == "keydown" && (event == 80 || event == 27 || event == "START_FORWARD")) {
      if(!window.menuOpen) handlePauseKey();
      return;
    }
    if((strict && ((player && player.dead) || window.paused)) || window.nokeys) return;

    // If there is a known response to this character code, do it
    if(responses[event])
      responses[event](player.keys);
    // Otherwise only complain if verbosity[name] is true
    else mlog(name, "Could not", name,  event);

    // Record this in the history
    window.gamehistory[gamecount] = [keydown, event];
  };
}

function keydown(event) {
  // While the start menu is open, keys drive the menu instead of Mario.
  if(window.menuOpen) {
    var mcode = (typeof(event) === "object" || event.which) ? event.which : event;
    menuKeyDown(mcode);
    return;
  }
  var code = (typeof(event) === "object" || event.which) ? event.which : event;
  if(code == 80 || code == 27) { handlePauseKey(); return; }
  if((player && player.dead) || window.paused || window.nokeys) return;
  var responses = controls["keydown"];
  // Allow this to be used as keyup(37) or keyup({which: 37})
  if(typeof(event) === "object" || event.which)
    event = event.which;
  if(responses[event])
      responses[event](player.keys);

  window.gamehistory[gamecount] = [keydown, event];
}

function keyup(event) {
  // While the start menu is open, key releases must not unpause the
  // game behind it (the pause key's keyup handler is an unpause).
  if(window.menuOpen) return;
  if(window.nokeys) return;
  var responses = controls["keyup"];
  // Allow this to be used as keyup(37) or keyup({which: 37})
  if(typeof(event) === "object" || event.which)
    event = event.which;
  if(responses[event])
      responses[event](player.keys);

  window.gamehistory[gamecount] = [keyup, event];
}

// Auto fire: when on, Mario throws fireballs automatically (C key / AUTO FIRE button)
// It also holds the run key, so Mario sprints exactly like holding FIRE
// in the original game. window.sprint_held tracks the physical FIRE
// input (F key / FIRE touch button / gamepad) separately, so switching
// AUTO FIRE off never leaves the run key stuck or cancels a real hold.
window.autofire = false;
window.autofire_pressed = false;
window.autofire_cool = 0;
window.sprint_held = false;
function toggleAutoFire(fromKey) {
  // Not during the castle rescue cutscene: Mario has stopped
  // shooting and the level is ending; keep the setting as-is.
  if(window.player && player.castleRescued) return;
  // Ignore key auto-repeat while C is held down
  if(fromKey && window.autofire_pressed) return;
  if(fromKey) window.autofire_pressed = true;
  else window.autofire_pressed = false;
  window.autofire = !window.autofire;
  if(window.player && player.keys) {
    if(window.autofire) player.keys.sprint = 1;
    else if(!window.sprint_held) player.keys.sprint = 0;
  }
  var btn = document.getElementById("btn-autofire");
  if(btn) btn.classList.toggle("on", window.autofire);
}

/* Start menu & two-player games (SELECT / PAUSE buttons)
 * The original game opens on a title screen: SELECT moves between
 * 1 PLAYER GAME and 2 PLAYER GAME, START begins. This engine used to
 * drop straight into World 1-1, so the menu is a small overlay shown
 * over the start of 1-1 whenever a new game begins (first load and
 * after a game over). In a 2-player game, Player 1 is Mario and
 * Player 2 is Luigi; turns alternate when a player dies or finishes
 * a level, and each player keeps their own lives, score, coins,
 * power and level progress — exactly like the original.
 */
window.twoPlayerMode = false;
window.currentPlayerNum = 1; // 1 = Mario, 2 = Luigi
window.playerSlots = null;
window.menuOpen = false;
window.menuChoice = 1;

function freshPlayerSlot() {
  return { lives: 99, score: 0, coins: 0, power: 1, map: [1, 1], out: false };
}

// Remember the current player's state in their slot.
function savePlayerSlot() {
  if(!window.playerSlots || !window.data) return;
  var slot = window.playerSlots[window.currentPlayerNum];
  slot.lives = data.lives.amount;
  slot.score = data.score.amount;
  slot.coins = data.coins.amount;
  slot.power = data.playerpower;
  slot.map = [currentmap[0], currentmap[1]];
  slot.out = slot.lives <= 0;
}

// Make the given player the current one: their lives, score, coins,
// power, level and character (Mario for 1, Luigi for 2) take over.
function loadPlayerSlot(num) {
  var slot = window.playerSlots[num];
  window.currentPlayerNum = num;
  data.lives.amount = slot.lives;
  data.score.amount = slot.score;
  data.scoreold = slot.score;
  data.coins.amount = slot.coins;
  data.playerpower = slot.power;
  window.currentmap = [slot.map[0], slot.map[1]];
  if(window.twoPlayerMode) {
    window.luigi = (num == 2);
    // setMap() calls storePlayerStats(), which reads the outgoing
    // (dead or finished) player's power — hand it the incoming
    // player's power so the saved power survives the switch.
    if(window.player) player.power = slot.power;
  }
  updateDataElement(data.lives);
  updateDataElement(data.score);
  updateDataElement(data.coins);
}

// The menu element is built on demand: after a game over the page
// body is rebuilt from scratch, so a static element could be gone.
function ensureMenuElement() {
  var el = document.getElementById("start-menu");
  if(el) return el;
  el = document.createElement("div");
  el.id = "start-menu";
  // Title screen stays clean: just the game choice. The how-to-play
  // instructions and the CHEAT menu live in the Pause panel only —
  // press PAUSE during play to see them.
  el.innerHTML =
    '<div class="menu-title">MARIO 1</div>' +
    '<div class="menu-option" id="menu-opt-1">1 PLAYER GAME</div>' +
    '<div class="menu-option" id="menu-opt-2">2 PLAYER GAME</div>' +
    '<div class="menu-hint">&copy; 2026 TRAN DIEN PHU<br />' +
    'HONEY - MUSE VIRTUAL ASSISTANT</div>';
  document.body.appendChild(el);
  return el;
}

function updateMenuCursor() {
  var one = document.getElementById("menu-opt-1"),
      two = document.getElementById("menu-opt-2");
  if(one) one.className = "menu-option" + (window.menuChoice == 1 ? " selected" : "");
  if(two) two.className = "menu-option" + (window.menuChoice == 2 ? " selected" : "");
}

function showStartMenu() {
  window.menuOpen = true;
  window.menuChoice = window.twoPlayerMode ? 2 : 1;
  var el = ensureMenuElement();
  el.style.display = "block";
  updateMenuCursor();
  pause();
  // The game is paused before its first frame, so paint the start of
  // World 1-1 once — the menu sits over the level, like a title
  // screen, instead of over a black canvas.
  if(window.refillCanvas) refillCanvas();
}

function hideStartMenu() {
  var el = document.getElementById("start-menu");
  if(el) el.style.display = "none";
}

function menuToggleChoice() {
  if(cheatPanelOpen()) return;
  window.menuChoice = (window.menuChoice % 2) + 1;
  updateMenuCursor();
}

function menuConfirm() {
  if(!window.menuOpen) return;
  window.menuOpen = false;
  hideStartMenu();
  startNewGame(window.menuChoice);
}

// Keys that reach the global keydown() while the menu is open
// (touch buttons and keys forwarded by the host page land here).
function menuKeyDown(code) {
  if(cheatPanelOpen()) {
    if(code == 80 || code == 27) closeCheatMenu();
    return;
  }
  if(code == 16 || code == 38 || code == 40) menuToggleChoice();
  else if(code == 13 || code == 32 || code == 80) menuConfirm();
}

// Real keyboard events inside the game frame: the normal key pipes
// are blocked while paused, so the menu listens on its own, first.
window.addEventListener("keydown", function(event) {
  if(!window.menuOpen) return;
  var code = event.keyCode || event.which;
  if(cheatPanelOpen()) {
    if(code != 80 && code != 27) return;
    closeCheatMenu();
  }
  else if(code == 16 || code == 38 || code == 40) menuToggleChoice();
  else if(code == 13 || code == 32 || code == 80) menuConfirm();
  else return;
  if(event.preventDefault) event.preventDefault();
  if(event.stopPropagation) event.stopPropagation();
}, true);

// Start a fresh game with the chosen number of players.
function startNewGame(numPlayers) {
  window.twoPlayerMode = (numPlayers == 2);
  window.playerSlots = { 1: freshPlayerSlot(), 2: freshPlayerSlot() };
  // Fresh totals for player 1 (loadPlayerSlot reads them back).
  data.score.amount = 0;
  data.coins.amount = 0;
  data.lives.amount = 99;
  data.playerpower = 1;
  loadPlayerSlot(1);
  if(!window.twoPlayerMode) {
    // 1-player games keep the saved Mario/Luigi preference.
    try { window.luigi = (localStorage && localStorage.luigi == "true"); }
    catch (err) { window.luigi = false; }
  }
  setMap(1, 1);
}

// A brief "whose turn" card between turns of a 2-player game.
function showTurnSplash() {
  var el = document.getElementById("turn-splash");
  if(!el) {
    el = document.createElement("div");
    el.id = "turn-splash";
    document.body.appendChild(el);
  }
  el.textContent = "PLAYER " + window.currentPlayerNum + " — " +
    (window.currentPlayerNum == 2 ? "LUIGI" : "MARIO");
  el.style.display = "block";
  pause();
  setTimeout(function() {
    el.style.display = "none";
    if(!window.menuOpen) unpause();
  }, 1600);
}

// After a death: in a 2-player game the turn passes to the other
// player (if they are still in the game); otherwise the same player
// retries, or it is game over when nobody has lives left.
function respawnAfterDeath() {
  if(window.twoPlayerMode && window.playerSlots) {
    savePlayerSlot();
    var other = window.currentPlayerNum == 1 ? 2 : 1,
        otherslot = window.playerSlots[other];
    if(otherslot && !otherslot.out && otherslot.lives > 0) {
      loadPlayerSlot(other);
      setMap();
      showTurnSplash();
    }
    else if(data.lives.amount > 0) setMap();
    else gameOver();
    return;
  }
  if(data.lives.amount) setMap();
  else gameOver();
}

// SELECT button / Shift key: choose on the start menu; during a
// 1-player game, swap Mario/Luigi (the same as the L key).
function pressSelect() {
  if(window.menuOpen) { menuToggleChoice(); return; }
  if(!window.twoPlayerMode && window.player && !window.paused) toggleLuigi();
}

// PAUSE button / P / Esc: starts the game from the start menu;
// during play it pauses and shows the panel, pressing it again
// resumes. While the cheat menu is open, PAUSE closes it instead.
// The game stays fully paused the whole time a panel is open.
function pressPause() {
  handlePauseKey();
}
function handlePauseKey() {
  if(window.menuOpen) { menuConfirm(); return; }
  if(cheatPanelOpen()) { closeCheatMenu(); return; }
  if(window.editing && !editor.playing) return;
  if(window.paused) {
    // Only resume from the player's own pause panel; internal
    // pauses (start menu, turn splash, level loads) are not ours
    // to cancel.
    if(pausePanelOpen()) { hidePausePanel(); unpause(); }
    return;
  }
  pause(true);
  showPausePanel();
}
function pausePanelOpen() {
  var el = document.getElementById("pause-panel");
  return !!(el && el.style.display == "block");
}

/*
 * CHEAT menu
 *
 * Opened only from the pause panel (hidden from the title screen).
 * Toggles are session-only (nothing is saved): while a cheat is on
 * the game plays normally, just with that advantage; turning it off
 * restores the normal rules. The hooks live where the rules are:
 *   lives      -> killPlayer() never spends a life (things.js)
 *   invincible -> killPlayer() ignores enemy hits and rescues falls
 *   crouch     -> killPlayer() ignores enemy hits while crouching
 *   time       -> updateDataTime() never runs the clock (data.js)
 *   fire       -> upkeep() keeps Mario in fire form (upkeep.js)
 * The level grid jumps straight to any level 1-1 .. 8-4.
 */
window.cheats = { lives: false, invincible: false, time: false, fire: false, crouch: false };
window.cheatReturn = "game";

var CHEAT_ROWS = [
  ["lives", "INFINITE LIVES"],
  ["invincible", "INVINCIBLE"],
  ["time", "INFINITE TIME"],
  ["fire", "ALWAYS FIRE FLOWER"],
  ["crouch", "CROUCH = INVINCIBLE"]
];

function cheatPanelOpen() {
  var el = document.getElementById("cheat-panel");
  return !!(el && el.style.display == "block");
}

function ensureCheatPanel() {
  var el = document.getElementById("cheat-panel");
  if(el) return el;
  el = document.createElement("div");
  el.id = "cheat-panel";
  var html = '<div class="cheat-title">CHEAT</div>';
  for(var i = 0; i < CHEAT_ROWS.length; i++)
    html += '<button type="button" class="cheat-row" data-cheat="' + CHEAT_ROWS[i][0] + '">' +
      '<span class="cheat-name">' + CHEAT_ROWS[i][1] + '</span>' +
      '<span class="cheat-state">OFF</span></button>';
  html += '<div class="cheat-subtitle">GO TO LEVEL</div><div class="cheat-levels">';
  for(var w = 1; w <= 8; w++)
    for(var l = 1; l <= 4; l++)
      html += '<button type="button" class="cheat-level" data-level="' + w + '-' + l + '">' + w + '-' + l + '</button>';
  html += '</div><button type="button" class="cheat-close" data-close="1">CLOSE</button>';
  el.innerHTML = html;
  el.addEventListener("click", function(event) {
    var target = event.target;
    while(target && target != el && !target.getAttribute("data-cheat") && !target.getAttribute("data-level") && !target.getAttribute("data-close"))
      target = target.parentNode;
    if(!target || target == el) return;
    var key = target.getAttribute("data-cheat"),
        level = target.getAttribute("data-level");
    if(key) {
      window.cheats[key] = !window.cheats[key];
      updateCheatPanel();
      // Turning a cheat on refills what it protects right away:
      // infinite lives back to 99, infinite time back to 999.
      if(window.cheats[key] && window.data) {
        if(key == "lives") {
          data.lives.amount = 99;
          updateDataElement(data.lives);
          if(window.twoPlayerMode && window.playerSlots)
            window.playerSlots[window.currentPlayerNum].lives = 99;
        }
        else if(key == "time") {
          data.time.amount = 999;
          if(window.map) map.time = 999;
          updateDataElement(data.time);
        }
      }
      // Turning Always Fire Flower on raises Mario to fire form
      // right away, even behind the panel.
      if(key == "fire" && window.cheats.fire &&
         window.enforceAlwaysFireFlower) {
        enforceAlwaysFireFlower();
        if(window.refillCanvas && window.area) refillCanvas();
      }
      try { AudioPlayer.play("Coin"); } catch(e) {}
    }
    else if(level) {
      var parts = level.split("-");
      cheatGoToLevel(parseInt(parts[0], 10), parseInt(parts[1], 10));
    }
    else if(target.getAttribute("data-close")) closeCheatMenu();
  });
  document.body.appendChild(el);
  return el;
}

function updateCheatPanel() {
  var el = document.getElementById("cheat-panel");
  if(!el) return;
  var rows = el.querySelectorAll(".cheat-row");
  for(var i = 0; i < rows.length; i++) {
    var key = rows[i].getAttribute("data-cheat"),
        on = !!window.cheats[key];
    rows[i].className = "cheat-row" + (on ? " on" : "");
    rows[i].querySelector(".cheat-state").textContent = on ? "ON" : "OFF";
  }
}

function openCheatMenu(from) {
  window.cheatReturn = from || "game";
  // The game is fully stopped while the cheat panel is open.
  if(window.pause) pause();
  var el = ensureCheatPanel();
  updateCheatPanel();
  el.style.display = "block";
}

function closeCheatMenu() {
  var el = document.getElementById("cheat-panel");
  if(el) el.style.display = "none";
  // Opened from the pause panel: go back to it (the game is still
  // paused). Opened from the start menu: the menu is still behind.
  if(window.cheatReturn == "pause") showPausePanel();
}

// Jump straight to a level. From the title menu this starts a fresh
// 1-player game first; during play it keeps the current lives and
// power, and in a 2-player game the current player's own progress
// moves to the chosen level too. The score does NOT carry over:
// a cheat jump starts the chosen level from zero points.
function cheatGoToLevel(w, l) {
  var el = document.getElementById("cheat-panel");
  if(el) el.style.display = "none";
  hidePausePanel();
  if(window.menuOpen) {
    window.menuOpen = false;
    hideStartMenu();
    startNewGame(1);
  }
  if(window.data) {
    data.score.amount = 0;
    data.scoreold = 0;
    updateDataElement(data.score);
  }
  if(window.twoPlayerMode && window.playerSlots) {
    window.playerSlots[window.currentPlayerNum].map = [w, l];
    window.playerSlots[window.currentPlayerNum].score = 0;
  }
  // Levels that open with a walk-to-the-pipe intro above ground
  // (1-2, 2-2, 4-2, 7-2): a cheat jump goes straight to the start
  // of the level proper (underground/underwater), not the pipe.
  var startLoc = (l == 2 && (w == 1 || w == 2 || w == 4 || w == 7)) ? 1 : 0;
  setMap(w, l, startLoc);
  if(window.paused) unpause();
}

/*
 * Pause panel: RESUME, CHEAT and the how-to-play instructions,
 * shown only when the player pauses with the P key or the PAUSE
 * button. (The game's own internal pauses — level loads, turn
 * changes, the start menu — never show it.)
 */
function ensurePausePanel() {
  var el = document.getElementById("pause-panel");
  if(el) return el;
  el = document.createElement("div");
  el.id = "pause-panel";
  el.innerHTML =
    '<div class="pause-title">PAUSED</div>' +
    '<button type="button" class="pause-btn" data-act="resume">RESUME</button>' +
    '<button type="button" class="pause-btn" data-act="cheat">CHEAT</button>' +
    '<div class="pause-hint">MOVE: D-PAD / ARROWS / WASD<br />' +
    'JUMP: JUMP BUTTON / SPACE / W<br />' +
    'FIRE/SPRINT: FIRE BUTTON / F<br />AUTO FIRE: C<br />' +
    'SELECT: CHOOSE / SWAP MARIO-LUIGI<br />' +
    'PAUSE: P/ESC &middot; MUTE: M</div>';
  el.addEventListener("click", function(event) {
    var act = event.target.getAttribute && event.target.getAttribute("data-act");
    if(act == "resume") { hidePausePanel(); unpause(); }
    else if(act == "cheat") { hidePausePanel(); openCheatMenu("pause"); }
  });
  document.body.appendChild(el);
  return el;
}

function showPausePanel() {
  if(window.menuOpen || cheatPanelOpen()) return;
  ensurePausePanel().style.display = "block";
}

function hidePausePanel() {
  var el = document.getElementById("pause-panel");
  if(el) el.style.display = "none";
}

function contextmenu(event) {
  if(event.preventDefault)
    event.preventDefault();
}

function mousedown(event) {
  // Right click
  if(event.which == 3) {
    if(paused && pausePanelOpen()) { hidePausePanel(); unpause(); }
    else if(!paused && ((!window.editor) || (!editing && !editor.playing))) { pause(true); showPausePanel(); }
    if(event.preventDefault)
      event.preventDefault()
  }
}

function scriptKeys(oldhistory) {
  var i, entry;
  for(i in oldhistory) {
    entry = oldhistory[i];
    TimeHandler.addEvent(entry[0], i, entry[1]);
    TimeHandler.addEvent(function() { alert(entry[0].name + ", " + entry[1]) }, i);
  }
}


function lulz(options, timer) {
  player.star = true;
  options = options || [Goomba];
  timer = timer || 7;
  TimeHandler.addEventInterval(function() {
    if(characters.length > 210) return;
    var lul = new Thing(options[randInt(options.length)], randBoolJS(), randBoolJS());
    lul.yvel = random() * -unitsizet4;
    lul.xvel = lul.speed = random() * unitsizet2 * randSign();
    addThing(lul, (32 * random() + 128) * unitsize, (88 * random()) * unitsize);
  }, timer, Infinity);
}
function superlulz() {
  lulz([Goomba, Koopa, Beetle, HammerBro, Lakitu, Podoboo, Blooper]);
}
function hyperlulz() {
  lulz([Bowser], 21);
}
function maxlulz() {
  // Sigh....
  // window.palette = arrayShuffle(window.palette, 1);
  // clearAllSprites(true);
  TimeHandler.addEventInterval(function(arr) {
      setAreaSetting(arr[randInt(arr.length)]);
    }, 7, Infinity, ["Overworld", "Underworld", "Underwater", "Sky", "Castle"]);
}

//Function to map a new key to a new action
function mapKeyToControl(action, keyCode) {
  
  //check if this mapping already exists
  if(window.controls.pipes[action].indexOf(keyCode) != -1) {
    return;
  }
  
  //add the new key to the current mapping
  window.controls.pipes[action].push(keyCode);
  var newPipes = window.controls.pipes;
  
  //Update the controls of the game
  window.controls = new Controls(newPipes);
  //Update the links between events and the game
  proliferate(body, {
      onkeydown: ControlsPipe("keydown", true),
      onkeyup: ControlsPipe("keyup", false),
      oncontextmenu: contextmenu,
      onmousedown: mousedown
    });
}

/* Triggers (from a UI)
*/
function setMessageTriggers() {
  // Commands will be sent in by these codes
  var command_codes = {
    setMap: triggerSetMap,
    startEditor: function() { loadEditor(); },
    toggleOption: function(data) { 
      var name = "toggle" + data.option;
      console.log(name, window[name]);
      if(window[name]) window[name]();
      else log("Could not toggle", name);
    },
	setKey: function(data) {
	  mapKeyToControl(data.action, data.keyCode);
	}
  };
  
  // When a message is received, send it to the appropriate command code
  window.addEventListener("message", function(event) {
    var data = event.data,
        type = data.type;
    // If the type is known, do it
    if(command_codes[type])
      command_codes[type](data);
    // Otherwise complain
    else {
      console.log("Unknown event type received:", type, ".\n", data);
    }
  });
}

// The UI has requested a map change
function triggerSetMap(data) {
  clearPlayerStats();
  setMap.apply(this, data.map || []);
  setLives(99);
}
