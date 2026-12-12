/* Upkeep.js */
// Contains functions associated with the upkeep

// Fixed-timestep accumulator: the simulation always advances in
// timer-sized steps, however long the last frame actually took.
// Before this, one upkeep call ran exactly one step no matter how
// much real time had passed, so on a busy screen (many enemies) the
// whole game ran in slow motion. Now a slow frame runs the steps it
// owes (capped, so a long stall cannot spiral) and renders once.
var upkeepLast = 0,
    upkeepAcc = 0;

function upkeep() {
  if(window.paused) { upkeepLast = 0; upkeepAcc = 0; window.nextupk = null; return; }
  window.nextupk = setTimeout(upkeep, timer);
  window.nextupkIsTimeout = true;

  var nowMs = (window.performance && performance.now) ? performance.now() : Date.now(),
      elapsed = upkeepLast ? nowMs - upkeepLast : 0;
  upkeepLast = nowMs;
  if(elapsed > 250) elapsed = 250; // tab switch / long stall: don't fast-forward
  if(elapsed < 0) elapsed = 0;
  adjustFPS(elapsed);

  var speed = window.speed || 1; // See utility.js::fastforward
  upkeepAcc += elapsed * speed;
  var steps = Math.floor(upkeepAcc / timer),
      maxSteps = 3 * speed;
  if(steps > maxSteps) { steps = maxSteps; upkeepAcc = 0; }
  else upkeepAcc -= steps * timer;

  // Holding FIRE (F key / FIRE touch button / gamepad) is the run
  // button, and AUTO FIRE keeps it held too. Re-asserting before the
  // steps (instead of after, as before) means a held FIRE always
  // makes Mario run at full speed in the very next step, even if a
  // respawn handed him a fresh keys object mid-hold.
  // Cutscenes (nokeys: flag walk, pipe, castle rescue) must not
  // shoot either: Auto Fire used to keep firing at the princess
  // while Mario stood next to her waiting for the level to end.
  if(window.player && player.alive && !player.dead && player.keys && !player.keys.crouch &&
     !window.nokeys && !player.castleRescued) {
    if(window.sprint_held || window.autofire) player.keys.sprint = 1;
    if(window.autofire && player.power == 3 && !window.menuOpen &&
       !(window.cheatPanelOpen && cheatPanelOpen()) &&
       !(window.pausePanelOpen && pausePanelOpen())) {
      window.autofire_cool -= steps;
      if(window.autofire_cool <= 0) {
        player.fire();
        window.autofire_cool = 21; // about 350ms at 60fps
      }
    }
  }

  // CHEAT: always fire flower — Mario is kept in fire form (power 3)
  // for as long as the cheat is on, even after a hit powers him down.
  enforceAlwaysFireFlower();

  for(var i = 0; i < steps; ++i) {
    // Rescue a player who is already past the flagpole (jumped over
    // the top, or past the castle) before anything gets culled.
    checkFlagCrossing();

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
  }

  // Re-check fire form after the steps, before rendering: a hit or
  // a size change landing mid-step must never be drawn, not even
  // for one frame (Mario briefly shrinking on the 1-2 staircase).
  enforceAlwaysFireFlower();

  // Render once per frame, however many steps ran.
  refillCanvas();
}

// CHEAT: always fire flower. Fire Mario keeps his fiery form for
// as long as the cheat is on: power, sprite height and the
// small/fiery classes are all held at fire form, at every render
// (refillCanvas calls this first), so no single frame can show
// him shrunk — not the grow/shrink animations and not entering a
// level. Crouching is the one deliberate exception: holding Down
// shows the fiery crouching sprite with its low collision box
// (he can slide under blocks and enter pipes), exactly like
// normal fire Mario; releasing Down stands him back up.
function enforceAlwaysFireFlower() {
  if(!(window.cheats && window.cheats.fire && window.player &&
       player.alive && !player.dead && !player.dying))
    return;
  var classes = " " + (player.className || "") + " ",
      crouchPose = classes.indexOf(" crouching ") >= 0;
  if(player.power != 3 || player.spriteheight < 16 ||
     classes.indexOf(" small ") >= 0 ||
     classes.indexOf(" fiery ") < 0 ||
     (player.height < 16 && !player.crouching) ||
     !player.canvas || player.canvas.height !== 16 * unitsize ||
     player.shrooming) {
    if(player.shrooming) {
      // Finish a grow animation instantly: its intermediate
      // sprites are the briefly-small Mario testers reported.
      player.shrooming = false;
      removeClasses(player, "shrooming shrooming1 shrooming2 shrooming3");
      if(window.TimeHandler && TimeHandler.clearClassCycle)
        TimeHandler.clearClassCycle(player, "shrooming");
      if(!player.movement) thingRetrieveVelocity(player);
    }
    player.power = 3;
    data.playerpower = 3;
    playerGetsBig(player, true);
    playerGetsFire(player, true);
    // Full-height canvas too: a stale 8-unit canvas drew fire
    // Mario a tile shorter after a respawn.
    if(!player.canvas || player.canvas.height !== 16 * unitsize) {
      updateSize(player);
      player.spriteKey = null;
    }
    if(player.crouching) {
      // Restoring fire form above (playerGetsBig) strips the
      // crouching class; put the pose back with its low box so a
      // held Down keeps Mario visibly seated.
      player.height = 11;
      updateBottom(player, 0);
      updateSize(player);
      if((" " + (player.className || "") + " ").indexOf(" crouching ") < 0)
        addClass(player, "crouching", true);
    }
    setThingSprite(player);
  }
  else if(player.crouching && !crouchPose) {
    // Crouching but the pose class was lost (grow/shrink/respawn
    // paths strip it): restore the seated sprite.
    addClass(player, "crouching");
  }
}

// The flag detector's collision box ends at the top of the pole, so
// a running jump from the staircase can sail clean over it — and
// over the castle — leaving Mario stuck past the end of the level,
// half sunk in the ground. Crossing the pole's x at any height
// finishes the level exactly like touching the flag.
function checkFlagCrossing() {
  if(!window.flagDetectors || !flagDetectors.length) return false;
  if(!window.player || !player.alive || player.dead || player.dying || player.piping) return false;
  var playerWorldRight = player.left + gamescreen.left + player.width * unitsize,
      detector, i;
  for(i = 0; i < flagDetectors.length; ++i) {
    detector = flagDetectors[i];
    if(detector.flagTriggered || detector.areaRef !== window.area) continue;
    if(playerWorldRight - unitsize > detector.flagWorldLeft * unitsize) {
      FlagCollision(player, detector);
      return true;
    }
  }
  return false;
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
    if(thing.libtype == "scenery" && thing.right < delx &&
       !(window.isSafeGroundScenery && isSafeGroundScenery(thing)))
      deleteThing(thing, scenery, i);
  }
}

function adjustFPS(elapsed) {
  if(!elapsed || elapsed <= 0) return;
  window.time_now = now();
  var fps_actual = roundDigit(1000 / elapsed, .001);
  if(fps_actual > fps_target * 2) fps_actual = fps_target * 2;

  window.fps = roundDigit((.7 * fps) + (.3 * fps_actual), .01);
  window.realtime = fps_target / fps;

  window.time_prev = time_now;
}

function pause(big) {
  if(paused && !window.nextupk) return;
  // Cancel whichever scheduler upkeep is waiting on. This used to
  // only cancelAnimationFrame(), but upkeep reschedules itself with
  // setTimeout(), so a "paused" game could keep running (and Auto
  // Fire kept scoring) behind the pause/cheat panels.
  if(window.nextupk) {
    if(window.nextupkIsTimeout) clearTimeout(window.nextupk);
    else cancelAnimationFrame(window.nextupk);
    window.nextupk = null;
  }
  upkeepLast = 0;
  upkeepAcc = 0;
  AudioPlayer.pause();
  paused = true;
  if(big) AudioPlayer.play("Pause");
}

function unpause() {
  if(!paused) return;
  window.nextupk = requestAnimationFrame(upkeep);
  window.nextupkIsTimeout = false;
  paused = false;
  AudioPlayer.resume();
}


// Solids by themselves don't really do much
function maintainSolids(update) {
  var delx = QuadsKeeper.getDelX(), solid, i;
  for(i = 0; i < solids.length; ++i) {
    solid = solids[i];
    if(solid.alive) {
      if(solid.movement) solid.movement(solid);
    }
    // Lift generators and their platforms are never culled behind
    // the camera: there are only a few per level, and culling them
    // meant that after passing a lift column once (or respawning
    // on safe ground before it, camera moved back) the lifts were
    // gone for good instead of still descending when Mario came
    // back to them. They shift with the camera like every solid,
    // so they are exactly where they belong when he returns.
    if(!solid.alive || (solid.right < delx &&
       solid.title != "PlatformGenerator" &&
       solid.movement != movePlatformSpawn &&
       !(window.isSafeGroundSupport && isSafeGroundSupport(solid)))) {
      deleteThing(solid, solids, i);
      --i; // splicing shifts the next solid into this slot
    }
  }
}

function maintainCharacters(update) {
  var delx = gamescreen.right + QuadsKeeper.getOutDifference(),
      delxLeft = QuadsKeeper.getDelX(),
      // Enemies (and coins) only update near the visible screen.
      // They spawn up to a third of a screen ahead and used to keep
      // simulating — gravity, quadrant assignment, collision checks
      // against everything nearby — well off both edges, which is
      // what made enemy-heavy screens lag and drop frames. Bullet
      // Bills and Lakitu are exempt: one flies in from off-screen
      // cannons, the other hovers relative to the player.
      margin = unitsizet32,
      viewLeft = -margin,
      viewRight = gameViewWidth() + margin,
      character, i;
  for(i = 0; i < characters.length; ++i) {
    character = characters[i];
    if(character.alive && !map.shifting &&
       (character.group == "coin" ||
        (character.group == "enemy" && character.title != "BulletBill" && character.title != "Lakitu"))) {
      if(character.right < delxLeft) {
        deleteThing(character, characters, i);
        --i;
        continue;
      }
      if(character.right < viewLeft || character.left > viewRight) {
        character.numquads = 0; // not in any quadrant: nothing collides with it
        continue;
      }
    }
    // Gravity
    if(!character.resting) {
      if(!character.nofall) character.yvel += character.gravity || map.gravity;
      character.yvel = min(character.yvel, map.maxyvel);
    } else character.yvel = 0;
    
    // Position updating and collision detection
    var prevLeft = character.left, prevRight = character.right;
    updatePosition(character);
    QuadsKeeper.determineThingQuadrants(character);
    character.under = character.undermid = false;
    determineThingCollisions(character);

    // The brick castle walls of 8-3 are background scenery (Mario
    // and enemies walk in front of them, so they cannot be solid),
    // but a fireball or Bullet Bill must not sail through a wall
    // face and hit whatever is on the other side, or be drawn
    // overlapping the bricks. A projectile crossing a wall's left
    // or right face within the wall's height stops there; one
    // already in front of the wall keeps flying until that face.
    if(character.alive && !character.dead &&
       (character.title == "FireBall" || character.title == "BulletBill") &&
       window.scenery) {
      for(var wi = 0; wi < scenery.length; ++wi) {
        var wall = scenery[wi];
        if(wall.title != "CastleWall" || !wall.alive) continue;
        if(character.bottom <= wall.top || character.top >= wall.bottom)
          continue;
        if((prevRight <= wall.left && character.right > wall.left) ||
           (prevLeft >= wall.right && character.left < wall.right)) {
          if(character.title == "FireBall") character.death(character);
          else killNormal(character);
          break;
        }
      }
    }
    
    // A player's fireball bursts on the first pipe or other
    // wall-like block in its path, and dies at the edge of the
    // visible screen. The normal side-bump test misses a ball
    // running low into a pipe (characterNotBumping lets it pass),
    // so Auto Fire balls sailed through pipes and killed enemies
    // behind them; and with no screen-edge limit they travelled
    // off-screen and killed frozen, unseen enemies, raising the
    // score on their own. fireEnemy() also refuses off-screen
    // targets, so nothing unseen can be shot or scored either way.
    if(character.alive && !character.dead && character.title == "FireBall") {
      if(character.right <= 0 || character.left >= gameViewWidth() ||
         character.top >= gameViewHeight()) {
        killNormal(character);
      }
      else if(window.solids && window.fireballHitsSolid) {
        for(var si = 0; si < solids.length; ++si) {
          if(fireballHitsSolid(character, solids[si], prevLeft, prevRight)) {
            character.death(character);
            break;
          }
        }
      }
    }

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
        --i;
      }
      else {
        if(!character.nomove && character.movement)
          character.movement(character);
        // if(update) updateDisplay(character);
      }
    }
    else if(!map.shifting) { deleteThing(character, characters, i); --i; }
    
  }
}

function maintainPlayer(update) {
  if(!player.alive) return;
  if(checkFlagCrossing()) return;

  // Remember the last firm ground Mario stood on (whole body plus a
  // margin supported), so a pit/lava fall can respawn him there near
  // the fall instead of at the level start (things.js).
  if(window.recordSafeGroundSpot) recordSafeGroundSpot(player);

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
      // Otherwise, since Player is below the gamescreen, kill him
      // dead — unless the invincibility cheat rescues him, in which
      // case he keeps his power.
      if(!(window.cheats && window.cheats.invincible)) clearPlayerStats();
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
  // The camera never scrolls back (see scrollWindow): Mario is
  // stopped at the left edge of the screen, like the original
  // game, instead of creeping back past it frame by frame.
  if(player.left < 0 && !map.shifting && !player.piping &&
     !player.dead && !player.dying) {
    setLeft(player, 0);
    if(player.xvel < 0) player.xvel = 0;
  }
  
  // Player is hitting something (stop jumping)
  if(player.under) player.jumpcount = 0;
  
  // Scrolloffset is how far over the middle player's right is
  // It's multiplied by 0 or 1 for map.canscroll.
  // The camera only ever follows Mario moving right, like the
  // original game: it never scrolls back, and it stops the moment
  // left is pressed — running right and then tapping left must not
  // keep the frame sliding (Mario skids/moves left on screen while
  // the world stays put). Position alone used to drive the scroll,
  // so a Mario pinned at the middle kept the frame moving even
  // while left was held.
  window.scrolloffset = (map.canscroll/* || (map.random && !map.noscroll)*/) * (player.right - gamescreen.middlex);
  if(scrolloffset > 0 && !map.shifting &&
     (player.xvel > 0 ||
      (player.resting && player.resting.xvel > 0)) &&
     player.keys.run >= 0 && !player.keys.left_down) {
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
    if(me.xvel) element.left = (element.left || 0) + me.xvel;
    if(me.yvel) element.top = (element.top || 0) + me.yvel;
    if(me.xvel || me.yvel) positionTextElement(element);
  }
}