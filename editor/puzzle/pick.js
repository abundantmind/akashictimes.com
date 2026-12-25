// pick.js — which puzzle file a given day plays (shared by /puzzle/, /leaderboard/ and the game's #puzzle route).
//
// A day with its own file (editor/puzzle/YYYY-MM-DD.json) plays that file. A day WITHOUT one recycles:
// it plays the puzzles listed in rotation.json in turn, one per day, counted from ROTATION_EPOCH.
// The leaderboard is keyed by the DATE, not the file, so a recycled puzzle still gets a fresh board each day.
// To add a puzzle to the rotation: drop its file in this folder and append its name to rotation.json.
// THE 12 DAYS OF CHRISTMAS (Jed 2026-12-25) are the Daily Puzzle while they last: Dec 25 2026 → Jan 5 2027
// plays editor/daily/day-01 … day-12, ahead of any dated file or the rotation.
(function(){
  var XMAS_START=Date.UTC(2026,11,25);            // Day 1; MUST match DAILY_YEAR in editor/index.html
  // date 'YYYY-MM-DD' → 1..12 during the season, else 0
  window.christmasDay=function(date){
    var p=date.split('-'), n=Math.round((Date.UTC(+p[0],+p[1]-1,+p[2])-XMAS_START)/864e5)+1;
    return n>=1&&n<=12?n:0;
  };
  var BASE='/editor/puzzle/';
  var ROTATION_EPOCH=Date.UTC(2026,11,18);        // Dec 18 2026 = rotation[0]; Dec 19 = rotation[1]; …
  function getJSON(u){ return fetch(u,{cache:'no-cache'}).then(function(r){ if(!r.ok) throw new Error('http '+r.status); return r.json(); }); }
  // date 'YYYY-MM-DD' → Promise of the level JSON (rejects only if neither the day's file nor the rotation can load)
  window.puzzleFor=function(date){
    var xmas=christmasDay(date);
    if(xmas) return getJSON('/editor/daily/day-'+(xmas<10?'0':'')+xmas+'.json');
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
