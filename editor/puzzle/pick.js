// pick.js — which puzzle file a given day plays (shared by /puzzle/, /leaderboard/ and the game's #puzzle route).
//
// A day with its own file (editor/puzzle/YYYY-MM-DD.json) plays that file. A day WITHOUT one recycles:
// it plays the puzzles listed in rotation.json in turn, one per day, counted from ROTATION_EPOCH.
// The leaderboard is keyed by the DATE, not the file, so a recycled puzzle still gets a fresh board each day.
// To add a puzzle to the rotation: drop its file in this folder and append its name to rotation.json.
(function(){
  var BASE='/editor/puzzle/';
  var ROTATION_EPOCH=Date.UTC(2026,11,18);        // Dec 18 2026 = rotation[0]; Dec 19 = rotation[1]; …
  function getJSON(u){ return fetch(u,{cache:'no-cache'}).then(function(r){ if(!r.ok) throw new Error('http '+r.status); return r.json(); }); }
  // date 'YYYY-MM-DD' → Promise of the level JSON (rejects only if neither the day's file nor the rotation can load)
  window.puzzleFor=function(date){
    return getJSON(BASE+date+'.json').catch(function(){
      return getJSON(BASE+'rotation.json').then(function(list){
        if(!list||!list.length) throw new Error('empty rotation');
        var p=date.split('-'), day=Math.round((Date.UTC(+p[0],+p[1]-1,+p[2])-ROTATION_EPOCH)/864e5);
        var i=((day%list.length)+list.length)%list.length;   // safe for dates before the epoch too
        return getJSON(BASE+list[i]);
      });
    });
  };
})();
