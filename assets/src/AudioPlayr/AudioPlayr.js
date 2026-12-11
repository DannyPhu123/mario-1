function playCurrentThemeHurry(name_raw) {
  AudioPlayer.playTheme("Hurry " + (name_raw || area.theme));
}

/* AudioPlayr.js
 * A library to play audio files derived from Full Screen Mario
 * This will:
 * 1. Load files via AJAX upon startup
 * 2. Create appropriate HTML5 <audio> elements 
 * 3. Play and pause those audio files on demand
*/
function AudioPlayr(settings) {
  "use strict";
  
  /* Member variables
  */
  var version = "1.0",
  
      // A list of filenames to be turned into <audio> objects
      library,
      
      // What file types to add as sources to sounds
      filetypes,
      
      // Currently playing sound objects, keyed by name (no extensions)
      sounds,
      
      // Short sound effects currently playing on fresh clone elements
      // (see play(): clones keep iOS Safari from stalling on replay).
      playing,
      
      // The currently playing theme
      theme,
      
      // Whether all sounds should be muted
      muted,
      
      // Directory from which audio files are AJAXed if needed
      directory,
      
      // What name to store the value of muted under localStorage
      localStorageMuted,
      
      // The function or int used to determine what playLocal's volume is
      getVolumeLocal,
      
      // The function or string used to get a default theme name
      getThemeDefault,
      
      // Default settings used when creating a new sound
      soundSettings;
      
  /* Public play functions
  */
  
  // Public: play
  // Plays a file from the library of files.
  // keepOriginal = true (themes only): reuse the single element, because a
  // looping theme must keep one persistent element.
  // Short sound effects play on a FRESH clone of the library element:
  // iOS Safari can stall the main thread when starting playback on an
  // <audio> element that has already played (WebKit bug 331785), which
  // freezes the game right when Mario jumps or grabs a coin. A never-used
  // element starts cleanly, and the file is cached so a fresh element
  // costs nothing. The pristine library element itself never plays.
  var play = this.play = function(name_raw, keepOriginal) {
    // The library element is the pristine, never-played source. Themes
    // also live in sounds[] while playing; short effects do NOT (their
    // clones are tracked in playing[] instead), so resume() never replays
    // a finished effect.
    var sound = sounds[name_raw] || library[name_raw];
    
    // If it's not in the library, we've got a problem
    if(!sound) {
      console.log("Unknown sound: '" + name_raw + "'");
      return sound;
    }
    
    // Short sound effect: play a fresh clone, track it for pause/mute.
    if(!keepOriginal) {
      // Keep the number of simultaneous effects small. On iOS every
      // extra <audio> element queues behind the others in the media
      // stack, so an unbounded pile-up (the end-of-level coin
      // countdown used to start one every 16ms) makes each new sound
      // arrive later than the last — audio drifting further and
      // further behind the action until the game stalls outright.
      // At the cap, retire the oldest effect to make room.
      while(playing.length >= 8) {
        var oldest = playing.shift();
        try { oldest.pause(); } catch (err) {}
      }
      var fresh = sound.cloneNode(true);
      fresh.volume = !muted ? 1 : 0;
      var p = fresh.play();
      if(p && p.catch) p.catch(function() {});
      fresh.addEventListener("ended", function() {
        var i = playing.indexOf(fresh);
        if(i !== -1) playing.splice(i, 1);
      });
      playing.push(fresh);
      return fresh;
    }
    
    // Theme / long sound: reuse the single element (looping needs it).
    sounds[name_raw] = sound;
    sound.name_raw = name_raw; // just to be sure
    soundStop(sound);
    sound.volume = !muted;
    
    // This plays the sound (guard the promise: iOS rejects play() with no
    // user gesture yet, and an unhandled rejection must not break the game).
    var p2 = sound.play();
    if(p2 && p2.catch) p2.catch(function() {});
    
    // If this was the first time the sound was added, let it know how to stop
    if(!(sound.used++))
      sound.addEventListener("ended", function() {
        soundFinish(sound, name_raw);
      });
    
    return sound;
  }
  
  // Public: playLocal
  // Changes the volume of a sound based on distance from the reference object
  this.playLocal = function(name_raw, location) {
    // Start off with a typical sound
    var sound = play(name_raw),
        volume_real;
    
    // If that sound didn't work, quit it
    if(!sound) return sound;
    
    // There must be a user-defined way to determine what the volume should be
    switch(getVolumeLocal.constructor) {
      case Function:
        volume_real = getVolumeLocal(location);
      break;
      case Number:
        volume_real = getVolumeLocal;
      break;
      default:
        volume_real = Number(volume_real) || 1;
      break;
    }
    sound.volume = sound.volume_real = volume_real /**/ = 0; /**/;
    
    return sound;
  }
  
  // Public: playTheme
  // Plays a theme as sounds.theme via play()
  // If no theme is provided, who the hell knows
  this.playTheme = function(name_raw, resume, loop) {
    // Set loop default to true
    loop = typeof loop !== 'undefined' ? loop : true;
    
    // If name_raw isn't given, use the default getter
    if(!name_raw) 
      switch(getThemeDefault.constructor) {
        case Function:
          name_raw = getThemeDefault();
        break
        case String:
          name_raw = getThemeDefault;
        break;
      }
    
    // First make sure there isn't already a theme playing
    if(sound = theme) {
      soundStop(sound);
      theme = undefined;
      delete sounds[sound.name_raw];
    }
    
    // This creates the sound (theme keeps its single element: looping
    // needs one persistent element).
    var sound = theme = play(name_raw, true);
    if(!sound) return sound;
    sound.loop = loop;
    
    // Don't resume the sound again if specified not to
    if(!resume)
      sound.used = false;
    
    // If it's used (no repeat), add the event listener to resume theme
    if(sound.used == 1)
      sound.addEventListener("ended", this.playTheme);
    
    return sound;
  }
  
  
  /* Public utilities
  */
  
  // Public: addEventListener
  // Adds an event listener to a sound, if it exists
  this.addEventListener = function(name_raw, event, func) {
    var sound = sounds[name_raw];
    if(sound) sound.addEventListenever(event, func);
  }
  
  // Public: addEventImmediate
  // Calls a function when a sound calls a trigger, or immediately if it's not playing
  this.addEventImmediate = function(name_raw, event, func) {
    var sound = sounds[name_raw];
    if(sound && !sound.paused)
      sound.addEventListener(event, func);
    else func();
  }
  
  // Public: toggleMute
  // Swaps whether mute is enabled, saving to localStorage if needed
  this.toggleMute = function() {
    // Swap all sounds' volume on muted
    muted = !muted;
    for(var i in sounds)
      sounds[i].volume = muted ? 0 : (sounds[i].volume_real || 1);
    for(var j = 0; j < playing.length; ++j)
      playing[j].volume = muted ? 0 : 1;
    // If specified, store this in localStorage
    if(localStorageMuted)
      try { localStorage[localStorageMuted] = muted; } catch (err) {}
  }
  
  // Public: simple pause and resume functions
  this.pause = function() {
    for(var i in sounds) if(sounds[i]) soundPause(sounds[i]);
    // Short effects are dropped, not paused: a paused effect never
    // fires "ended", so it would sit in the queue and then REPLAY,
    // stale, on the next resume() — one more source of sounds
    // arriving later and later the longer a session runs (every
    // death, flag grab and game pause used to add to the backlog).
    // Only long sounds and themes, kept in sounds[], resume.
    for(var j = 0; j < playing.length; ++j) soundPause(playing[j]);
    playing.length = 0;
  }
  this.resume = function() {
    for(var i in sounds) if(sounds[i]) soundPlay(sounds[i]);
  }
  this.pauseTheme = function() { if(theme) theme.pause(); }
  this.resumeTheme = function() {
    if(theme) {
      var p = theme.play();
      if(p && p.catch) p.catch(function() {});
    }
  }
  this.clear = function() {
    this.pause();
    sounds = {};
    playing = [];
    this.theme = undefined;
  }
  
  
  /* Public gets
  */
  this.getLibrary = function() { return library; }
  this.getSounds = function() { return sounds; }
  
  /* Private utilities
  */
  
  // Called when a sound is done to get it out of sounds
  function soundFinish(sound, name_raw) {
    if(sounds[name_raw])
      delete sounds[name_raw];
  }
  
  // Quick play, pause (play() promises are guarded: iOS Safari rejects
  // play() with no user gesture yet, and that must never throw).
  function soundPlay(sound) {
    var p = sound.play();
    if(p && p.catch) p.catch(function() {});
  }
  function soundPause(sound) { sound.pause(); }
  
  // Carefully stops a sound
  function soundStop(sound) {
    if(sound && sound.pause) {
      sound.pause();
      if(sound.readyState)
        sound.currentTime = 0;
    }
  }
  
  
  /* Private loading / resetting
  */
  
  // Sounds given as strings are requested via AJAX
  function libraryLoad() {
    var section, name, s_name, j;
    
    // For each given section (names, themes):
    for(s_name in library) {
      section = library[s_name];
      // For each thing in that section:
      for(j in section) {
        name = section[j];
        // Create the sound and store it in the container
        library[name] = createAudio(name, s_name);
      }
    }
  }
  
  // Creates an audio element, gives it the sources, and starts preloading.
  // NOTE (iPhone fix): do NOT call sound.play() here. iOS Safari blocks
  // playback before a user gesture, so playing ~40 sounds at load only
  // spins up media sessions that get rejected — and on iOS, starting
  // playback on an element can stall the main thread and freeze the game.
  // preload="auto" below already fetches the files; real playback starts
  // on demand, after the first tap (see touch.js unlockAudio).
  function createAudio(name, section) {
    var sound = document.createElement("Audio"),
        type, i;
    
    // Copy the default settings into the sound
    proliferate(sound, soundSettings);
    
    // Create an audio source for each child
    for(i in filetypes) {
      type = filetypes[i];
      sound.appendChild(proliferate(
        document.createElement("Source"), {
          type: "audio/" + type,
          src: directory + "/" + section + "/" + type + "/" + name + "." + type
        }
      ));
    }
    
    return sound;
  }
  
  // (This function copied from toned.js)
  // Copies everything from settings into the elem
  function proliferate(elem, settings) {
    var setting, i;
    for(i in settings) {
      if(typeof(setting = settings[i]) == "object") {
        if(!elem[i]) elem[i] = {};
        proliferate(elem[i], setting);
      }
      else elem[i] = setting;
    }
    return elem;  
  }
  
  /* Reset
  */
  function reset(settings) {
    library           = settings.library           || {};
    filetypes         = settings.filetypes         || ["mp3", "ogg"];
    muted             = settings.muted             || false;
    directory         = settings.directory         || "";
    localStorageMuted = settings.localStorageMuted || "";
    getVolumeLocal    = settings.getVolumeLocal    || 1;
    getThemeDefault   = settings.getThemeDefault   || "Theme";
    
    // Each sound starts with some certain settings
    var soundSetsRef  = settings.soundSettings     || {}
    soundSettings     = settings.soundSettings     || {
      preload: soundSetsRef.preload   || "auto",
      used:    0,
      volume:  0
    };
    
    // Sounds should always start blank
    sounds = {};
    playing = [];
    
    // If specified, use localStorageMuted to record muted's value
    if(localStorageMuted)
      try { muted = localStorage[localStorageMuted]; } catch (err) {}
    
    // Preload everything!
    libraryLoad();
  }
  
  reset(settings || {});
}
