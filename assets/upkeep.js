/* Upkeep.js */
// Contains functions associated with the upkeep

function upkeep() {
  if(window.paused) return;
  // window.nextupk = requestAnimationFrame(upkeep);
  window.nextupk = setTimeout(upkeep, timer);
  
  // See utility.js::fastforward
  for(var i = window.speed; i > 0; --i) {
    
    // Adjust for differences in performance
    adjustFPS();
    
    // Quadrants upkeep
    QuadsKeeper.determineAllQuadrants(solids);
    
    // Solids upkeep
    maintainSolids();

    // Scenery upkeep
    maintainScenery();
    
    // Character upkeep
    maintainCharacters();
    
    // Player specific
    maintainPlayer();
    
    // Texts upkeep, if there are any
    if(texts.length) maintainTexts();
    
    // Events upkeep
    TimeHandler.handleEvents();
    // handleEvents();
    
    refillCanvas();
    
  }
  
  // Auto fire (C key / AUTO FIRE button): throw fireballs automatically,
  // and keep the run key held so Mario sprints like holding FIRE in the
  // original game (re-asserted here so it also survives respawns).
  if(window.autofire && window.player && player.alive && !player.dead && !player.keys.crouch) {
    player.keys.sprint = 1;
    if(player.power == 3 && --window.autofire_cool <= 0) {
      player.fire();
      window.autofire_cool = 21; // about 350ms at 60fps
    }
  }

  // Holding FIRE (F key / FIRE touch button / gamepad) is the run
  // button: while it is physically held, keep the sprint key asserted.
  // Re-asserting every frame (like auto fire above) means a held FIRE
  // always makes Mario run at full speed, even if a respawn or a
  // location change handed him a fresh keys object mid-hold.
  if(window.sprint_held && window.player && player.alive && !player.dead && !player.keys.crouch) {
    player.keys.sprint = 1;
  }

  // CHEAT: always fire flower — Mario is kept in fire form (power 3)
  // for as long as the cheat is on, even after a hit powers him down.
  if(window.cheats && window.cheats.fire && window.player && player.alive && !player.dead && !player.dying && !player.shrooming && player.power != 3) {
    player.power = 3;
    data.playerpower = 3;
    playerGetsBig(player, true);
    playerGetsFire(player, true);
    setThingSprite(player);
  }
}

// Scenery (clouds, hills, bushes, water...) is pure decoration, but
// unlike solids it was never culled: every decoration ever spawned
// stayed in the array and in the per-frame draw list for the rest of
// the level, so the game got slower the further you played — very
// noticeable halfway through a level on a phone. Cull it with the
// same threshold solids use. Only libtype "scenery" things go: the
// player and characters only pass through this array briefly while
// entering or leaving a pipe, and they keep their own libtype.
function maintainScenery() {
  var delx = QuadsKeeper.getDelX(), thing, i;
  for(i = scenery.length - 1; i >= 0; --i) {
    thing = scenery[i];
    if(thing.libtype == "scenery" && thing.right < delx)
      deleteThing(thing, scenery, i);
  }
}

function adjustFPS() {
  window.time_now = now();
  var time_diff = time_now - time_prev,
      fps_actual = roundDigit(1000 / time_diff, .001);
  
  window.fps = roundDigit((.7 * fps) + (.3 * fps_actual), .01);
  window.realtime = fps_target / fps;
  
  window.time_prev = time_now;
}

function pause(big) {
  if(paused && !window.nextupk) return;
  cancelAnimationFrame(nextupk);
  AudioPlayer.pause();
  paused = true;
  if(big) AudioPlayer.play("Pause");
}

function unpause() {
  if(!paused) return;
  window.nextupk = requestAnimationFrame(upkeep);
  paused = false;
  AudioPlayer.resume();
}


// Solids by themselves don't really do much
function maintainSolids(update) {
  for(var i = 0, solid; i < solids.length; ++i) {
    solid = solids[i];
    if(solid.alive) {
      if(solid.movement) solid.movement(solid);
    }
    if(!solid.alive || solid.right < QuadsKeeper.getDelX())
      deleteThing(solid, solids, i);
  }
}

function maintainCharacters(update) {
  var delx = gamescreen.right + QuadsKeeper.getOutDifference(),
      character, i;
  for(i = 0; i < characters.length; ++i) {
    character = characters[i];
    // Gravity
    if(!character.resting) {
      if(!character.nofall) character.yvel += character.gravity || map.gravity;
      character.yvel = min(character.yvel, map.maxyvel);
    } else character.yvel = 0;
    
    // Position updating and collision detection
    updatePosition(character);
    QuadsKeeper.determineThingQuadrants(character);
    character.under = character.undermid = false;
    determineThingCollisions(character);
    
    // Resting tests
    if(character.resting) {
      if(!characterOnResting(character, character.resting)) {
        character.resting = false; // Necessary for moving platforms :(
      } else {
        /*character.jumping = */character.yvel = false;
        setBottom(character, character.resting.top);
      }
    }
    
    // Movement or deletion
    // To do: rethink this...
    //// Good for performance if gamescreen.bottom - gamescreen.top is saved in screen and updated on shift
    // To do: is map.shifting needed?
    if(character.alive) {
      if(character.type != "player" && !map.shifting && 
          (character.numquads == 0 || character.left > delx) && !character.outerok) {
          // (character.top > gamescreen.bottom - gamescreen.top || character.left < + quads.width * -1)) {
        deleteThing(character, characters, i);
      }
      else {
        if(!character.nomove && character.movement)
          character.movement(character);
        // if(update) updateDisplay(character);
      }
    }
    else if(!map.shifting) deleteThing(character, characters, i);
    
  }
}

function maintainPlayer(update) {
  if(!player.alive) return;

  // CHEAT support: remember the last spot Mario stood on solid
  // ground (in world coordinates), so the invincibility cheat can
  // rescue him from a pit instead of killing him (things.js).
  if(player.resting && !player.piping && !player.dying && !map.shifting)
    window.cheatSafeSpot = { worldLeft: player.left + gamescreen.left, bottom: player.bottom };

  // Player is falling
  if(player.yvel > 0) {
    if(!map.underwater) player.keys.jump = 0;
    // Jumping?
    if(!player.jumping) {
      // Paddling? (from falling off a solid)
      if(map.underwater) {
        if(!player.paddling) {
          switchClass(player, "paddling", "paddling");
          player.padding = true;
        }
      }
      else {
        addClass(player, "jumping");
        player.jumping = true;
      }
    }
    // Player has fallen too far
    if(!player.piping && !player.dying && player.top > gamescreen.deathheight) {
      // If the map has an exit loc (cloud world), transport there
      if(map.exitloc) {
        // Random maps will pretend he died
        if(map.random) {
          goToTransport(["Random", "Overworld", "Down"]);
          playerDropsIn();
          return;
        }
        // Otherwise just shift to the location
        return shiftToLocation(map.exitloc);
      }
      // Otherwise, since Player is below the gamescreen, kill him dead
      clearPlayerStats();
      killPlayer(player, 2);
    }
  }
  
  // Player is moving to the right
  if(player.xvel > 0) {
    if(player.right > gamescreen.middlex) {
      // If Player is to the right of the gamescreen's middle, move the gamescreen
      if(player.right > gamescreen.right - gamescreen.left)
        player.xvel = min(0, player.xvel);
    }
  }
  // Player is moving to the left
  else if(player.left < 0) {
    // Stop Player from going to the left.
    player.xvel = max(0, player.xvel);
  }
  
  // Player is hitting something (stop jumping)
  if(player.under) player.jumpcount = 0;
  
  // Scrolloffset is how far over the middle player's right is
  // It's multiplied by 0 or 1 for map.canscroll
  window.scrolloffset = (map.canscroll/* || (map.random && !map.noscroll)*/) * (player.right - gamescreen.middlex);
  if(scrolloffset > 0 && !map.shifting) {
    scrollWindow(lastscroll = round(min(player.scrollspeed, scrolloffset)));
  }
  else lastscroll = 0;
}

// Deletion checking is done by an interval set in shiftToLocation
// This simply does velocity
function maintainTexts() {
  var element, me, i;
  for(i = texts.length - 1; i >= 0; --i) {
    me = texts[i];
    element = me.element || me;
    if(me.xvel) elementShiftLeft(element, me.xvel);
    if(me.yvel) elementShiftTop(element, me.yvel);
  }
}