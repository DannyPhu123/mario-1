/* Load.js */
// Maps are loaded via AJAX, then turned into functions by injecting
// them as a <script> tag. The old code compiled the response text with
// the Function constructor, but the hosting page's Content Security
// Policy does not allow 'unsafe-eval', so that threw an EvalError on
// phones.
// Ordinary script elements are allowed by the CSP, so each map file's
// body (statements that use `map`) is wrapped in a function inside an
// injected script tag instead — no eval, no Function constructor.

/* Maps */

function startLoadingMaps() {
    // Don't attempt to ajax if on a local system, it'll just crash and you'll look like a fool
  if(window.location.protocol == "file:") return;

  // Over-eager loading ftw!
  passivelyLoadMap([1,2], new XMLHttpRequest());
}

// Finds a map, loads it, then recurses on the next map
function passivelyLoadMap(map, ajax) {
  // Don't try to load worlds 9 and up
  if(!map || map[0] > 8 || map[1] <= 0) return;

  // Maps/WorldXY.js
  var url = "Maps/World" + map[0] + "" + map[1] + ".js"
  ajax.open("GET", url, true);
  mlog("Maps", "Requesting:", url);
  ajax.send();
  ajax.onreadystatechange = function() {
    if(ajax.readyState != 4) return;

    // Map file found, load it up!
    if(ajax.status == 200) {
      var func = compileMapSource(ajax.responseText);
      if(func) mapfuncs[map[0]][map[1]] = func;
      if(window.parentwindow && parentwindow.onMapLoad) {
        parentwindow.onMapLoad(map[0],map[1]);
        setTimeout(function() { parentwindow.onMapLoad(map[0],map[1]); }, 2100); // just in case
      }
      mlog("Maps", " Loaded: Maps/World" + map[0] + "" + map[1] + ".js");
    }
    // Otherwise, unless it just was a 404, return
    else if(ajax.status != 404) return;

    setTimeout(function() { passivelyLoadMap(setNextLevelArr(map), ajax); }, 7);
  };
}

// Wraps a raw map file body in a function without eval or the Function
// constructor: the
// source is placed in a <script> element (allowed by the page CSP),
// which runs synchronously when appended, and the function it defines
// is read back off window. Returns null if anything went wrong, in
// which case the copy of the map already built into maps.js is used.
var mapSourceCount = 0;
function compileMapSource(source) {
  var key = "__mario1_map_" + (++mapSourceCount),
      script = document.createElement("script"),
      func;
  script.textContent = "window[" + JSON.stringify(key) + "] = function(map) {\n" + source + "\n};";
  (document.head || document.documentElement).appendChild(script);
  func = window[key];
  delete window[key];
  if(script.parentNode) script.parentNode.removeChild(script);
  return (typeof func == "function") ? func : null;
}

function setNextLevelArr(arr) {
  if(arr[1]++ == 4) {
    ++arr[0];
    arr[1] = 1;
  }
  return arr;
}
