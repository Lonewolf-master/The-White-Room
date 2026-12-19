'use strict';
const assert = require('node:assert/strict');
let pieceSet = 'classic';
const GLYPHS={wK:'♔',wQ:'♕',wR:'♖',wB:'♗',wN:'♘',wP:'♙',bK:'♚',bQ:'♛',bR:'♜',bB:'♝',bN:'♞',bP:'♟'};
const PIECE_SETS=[
 {id:'classic',name:'Classic glyphs',description:'The familiar traditional chess symbols. Lightweight and instantly recognisable.'},
 {id:'staunton',name:'Staunton',description:'Sculpted tournament-inspired silhouettes with traditional bases and piece details.'},
 {id:'studio',name:'Studio forms',description:'A modern geometric interpretation with stronger contours and warm accent details.'}
];
const PIECE_ART={
 staunton:{
  P:'<circle class="body" cx="50" cy="27" r="12"/><path class="body" d="M42 40 Q50 45 58 40 L65 72 H35Z"/><path class="detail" d="M42 50h16M39 65h22"/>',
  R:'<path class="body" d="M31 23h10v8h6v-8h6v8h6v-8h10v20l-5 5v24H36V48l-5-5Z"/><path class="detail" d="M39 51v15m11-15v15m11-15v15"/>',
  N:'<path class="body" d="M30 73 Q37 63 34 52 Q31 39 42 27 L52 17 58 29 68 37 72 49 64 54 62 72Z"/><path class="detail" d="M49 31 57 38 65 42M48 43l-7 7m15-17 5-5"/><circle class="accent" cx="55" cy="35" r="2.6"/>',
  B:'<path class="body" d="M50 13 Q65 28 61 41 Q59 49 67 58 L63 72H37L33 58Q41 49 39 41Q35 28 50 13Z"/><path class="detail" d="m44 28 12 18M50 16v5"/><circle class="accent" cx="50" cy="13" r="3"/>',
  Q:'<path class="body" d="M31 34 39 48 50 29 61 48 69 34 64 68H36Z"/><path class="body" d="M36 68h28v6H36z"/><circle class="accent" cx="31" cy="31" r="4"/><circle class="accent" cx="50" cy="25" r="4"/><circle class="accent" cx="69" cy="31" r="4"/><path class="detail" d="M39 56h22"/>',
  K:'<path class="body" d="M38 37h24l-3 10 8 25H33l8-25Z"/><path class="body" d="M46 13h8v10h9v7h-9v8h-8v-8h-9v-7h9Z"/><path class="detail" d="M43 51h14M40 64h20"/>'
 },
 studio:{
  P:'<path class="body" d="M50 14 64 29 60 40 70 76H30L40 40 36 29Z"/><circle class="accent" cx="50" cy="28" r="7"/><path class="detail" d="M41 53h18M37 66h26"/>',
  R:'<path class="body" d="M29 22h12v9h6V22h6v9h6v-9h12v15H65v31H35V37h-6Z"/><path class="detail" d="M42 44v21m16-21v21M35 73h30"/>',
  N:'<path class="body" d="M28 73 34 56 31 43 43 24 58 16 59 31 73 43 69 57 61 58 61 73Z"/><path class="detail" d="m43 28 5 13 13 6M40 48l-6 9"/><circle class="accent" cx="59" cy="35" r="2.8"/>',
  B:'<path class="body" d="M50 12 68 39 61 49 69 73H31L39 49 32 39Z"/><path class="detail" d="m43 29 14 19M50 17v6M39 60h22"/><circle class="accent" cx="50" cy="12" r="3"/>',
  Q:'<path class="body" d="M28 30 39 43 50 20 61 43 72 30 64 72H36Z"/><path class="detail" d="M38 57h24M33 76h34"/><circle class="accent" cx="28" cy="27" r="4"/><circle class="accent" cx="50" cy="17" r="4"/><circle class="accent" cx="72" cy="27" r="4"/>',
  K:'<path class="body" d="M35 39h30l-4 33H39Z"/><path class="body" d="M47 10h6v10h10v6H53v10h-6V26H37v-6h10Z"/><path class="detail" d="M41 52h18M39 66h22"/>'
 }
};
function pieceMarkup(code,context='board',setOverride=null){
 const color=code[0],type=code[1],sideName=color==='w'?'white':'black',skin=setOverride||pieceSet;
 if(skin==='classic')return `<span class="piece ${sideName}">${GLYPHS[code]}</span>`;
 const base='<path class="body" d="M25 87 Q25 82 31 81 L35 75 H65 L69 81 Q75 82 75 87 Q75 91 50 92 Q25 91 25 87Z"/><path class="detail" d="M34 82h32"/>';
 const art=(PIECE_ART[skin]||PIECE_ART.staunton)[type]||'';
 return `<svg class="piece-svg ${sideName} skin-${skin} ${context}" viewBox="0 0 100 100" role="img" aria-label="${sideName} ${PIECE_INFO[type]?.[0]||type}">${base}${art}</svg>`;
}

const PIECE_INFO={K:['King','Moves one square in any direction. The king is never allowed to move into check. Castling is a special king move involving a rook.'],Q:['Queen','Moves any number of squares horizontally, vertically or diagonally, as long as the path is clear.'],R:['Rook','Moves any number of squares horizontally or vertically. Rooks also take part in castling.'],B:['Bishop','Moves any number of squares diagonally. Each bishop stays on its original colour of square.'],N:['Knight','Moves in an L shape: two squares in one direction, then one square sideways. It is the only piece that can jump over others.'],P:['Pawn','Moves one square forward, or two from its starting square when clear. Captures one square diagonally. Promotion happens on the farthest rank; en passant is a special capture.']};
const FILES='abcdefgh';
function initialState(){
 const back='RNBQKBNR',board=Array.from({length:8},()=>Array(8).fill(null));
 for(let c=0;c<8;c++){board[0][c]='b'+back[c];board[1][c]='bP';board[6][c]='wP';board[7][c]='w'+back[c];}
 return {board,turn:'w',castle:{wK:true,wQ:true,bK:true,bQ:true},ep:null,halfmove:0,fullmove:1,history:[],san:[],ratings:[],lastMove:null};
}
function cloneState(s){return {board:s.board.map(r=>r.slice()),turn:s.turn,castle:{...s.castle},ep:s.ep?{...s.ep}:null,halfmove:s.halfmove,fullmove:s.fullmove,history:s.history.slice(),san:s.san.slice(),ratings:(s.ratings||[]).map(x=>({...x})),lastMove:s.lastMove?structuredClone(s.lastMove):null};}
function coordName([r,c]){return FILES[c]+(8-r)}
function parseCoord(sq){return [8-Number(sq[1]),FILES.indexOf(sq[0])];}
function inside(r,c){return r>=0&&r<8&&c>=0&&c<8}
function enemy(color){return color==='w'?'b':'w'}
function findKing(board,color){for(let r=0;r<8;r++)for(let c=0;c<8;c++)if(board[r][c]===color+'K')return [r,c];return null}
function isAttacked(board,r,c,by){
 const pawnRow=r+(by==='w'?1:-1);
 for(const dc of [-1,1])if(inside(pawnRow,c+dc)&&board[pawnRow][c+dc]===by+'P')return true;
 for(const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]])if(inside(r+dr,c+dc)&&board[r+dr][c+dc]===by+'N')return true;
 for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)if((dr||dc)&&inside(r+dr,c+dc)&&board[r+dr][c+dc]===by+'K')return true;
 const rays=[[-1,0,'RQ'],[1,0,'RQ'],[0,-1,'RQ'],[0,1,'RQ'],[-1,-1,'BQ'],[-1,1,'BQ'],[1,-1,'BQ'],[1,1,'BQ']];
 for(const [dr,dc,allowed] of rays){let rr=r+dr,cc=c+dc;while(inside(rr,cc)){const p=board[rr][cc];if(p){if(p[0]===by&&allowed.includes(p[1]))return true;break;}rr+=dr;cc+=dc;}}
 return false;
}
function inCheck(state,color){const k=findKing(state.board,color);return !!k&&isAttacked(state.board,k[0],k[1],enemy(color));}
function pseudoMoves(state,color){
 const b=state.board,out=[];
 const add=(fr,fc,tr,tc,promotion=null,ep=false,castle=null)=>{if(b[tr][tc]?.[1]==='K')return;out.push({from:[fr,fc],to:[tr,tc],promotion,ep,castle});};
 for(let r=0;r<8;r++)for(let c=0;c<8;c++){
  const p=b[r][c];if(!p||p[0]!==color)continue;const t=p[1];
  if(t==='P'){
   const dir=color==='w'?-1:1,start=color==='w'?6:1,promo=color==='w'?0:7,nr=r+dir;
   if(inside(nr,c)&&!b[nr][c]){if(nr===promo){for(const x of ['Q','R','B','N'])add(r,c,nr,c,x);}else{add(r,c,nr,c);const nn=r+2*dir;if(r===start&&!b[nn][c])add(r,c,nn,c);}}
   for(const dc of [-1,1]){const nc=c+dc;if(!inside(nr,nc))continue;if(b[nr][nc]&&b[nr][nc][0]!==color){if(nr===promo){for(const x of ['Q','R','B','N'])add(r,c,nr,nc,x);}else add(r,c,nr,nc);}else if(state.ep&&state.ep.r===nr&&state.ep.c===nc)add(r,c,nr,nc,null,true);}
  }else if(t==='N'){
   for(const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]){const rr=r+dr,cc=c+dc;if(inside(rr,cc)&&(!b[rr][cc]||b[rr][cc][0]!==color))add(r,c,rr,cc);}
  }else{
   const dirs=t==='B'?[[-1,-1],[-1,1],[1,-1],[1,1]]:t==='R'?[[-1,0],[1,0],[0,-1],[0,1]]:[[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]];
   for(const [dr,dc] of dirs){let rr=r+dr,cc=c+dc;while(inside(rr,cc)){if(!b[rr][cc])add(r,c,rr,cc);else{if(b[rr][cc][0]!==color)add(r,c,rr,cc);break;}if(t==='K')break;rr+=dr;cc+=dc;}}
   if(t==='K'&&!inCheck(state,color)){
    const row=color==='w'?7:0,opp=enemy(color);
    if(state.castle[color+'K']&&!b[row][5]&&!b[row][6]&&b[row][7]===color+'R'&&!isAttacked(b,row,5,opp)&&!isAttacked(b,row,6,opp))add(row,4,row,6,null,false,'K');
    if(state.castle[color+'Q']&&!b[row][1]&&!b[row][2]&&!b[row][3]&&b[row][0]===color+'R'&&!isAttacked(b,row,3,opp)&&!isAttacked(b,row,2,opp))add(row,4,row,2,null,false,'Q');
   }
  }
 }
 return out;
}
function applyRaw(state,move){
 const b=state.board;const [fr,fc]=move.from,[tr,tc]=move.to;const piece=b[fr][fc],color=piece[0],type=piece[1];
 let captured=b[tr][tc];
 if(move.ep){captured=b[tr+(color==='w'?1:-1)][tc];b[tr+(color==='w'?1:-1)][tc]=null;}
 b[fr][fc]=null;
 b[tr][tc]=move.promotion?color+move.promotion:piece;
 if(move.castle){const row=color==='w'?7:0;if(move.castle==='K'){b[row][5]=b[row][7];b[row][7]=null;}else{b[row][3]=b[row][0];b[row][0]=null;}}
 if(type==='K'){state.castle[color+'K']=false;state.castle[color+'Q']=false;}
 if(type==='R'){
  if(fr===7&&fc===0)state.castle.wQ=false;if(fr===7&&fc===7)state.castle.wK=false;
  if(fr===0&&fc===0)state.castle.bQ=false;if(fr===0&&fc===7)state.castle.bK=false;
 }
 if(captured&&captured[1]==='R'){
  if(tr===7&&tc===0)state.castle.wQ=false;if(tr===7&&tc===7)state.castle.wK=false;
  if(tr===0&&tc===0)state.castle.bQ=false;if(tr===0&&tc===7)state.castle.bK=false;
 }
 state.ep=null;if(type==='P'&&Math.abs(tr-fr)===2)state.ep={r:(tr+fr)/2,c:fc};
 state.halfmove=(type==='P'||captured)?0:state.halfmove+1;
 if(color==='b')state.fullmove++;
 state.turn=enemy(color);state.lastMove={from:move.from.slice(),to:move.to.slice()};
 return captured;
}
function legalMoves(state,color=state.turn){
 return pseudoMoves(state,color).filter(m=>{const x=cloneState(state);applyRaw(x,m);return !inCheck(x,color)});
}
function moveUci(m){return coordName(m.from)+coordName(m.to)+(m.promotion?m.promotion.toLowerCase():'')}
function sameMove(a,b){return a.from[0]===b.from[0]&&a.from[1]===b.from[1]&&a.to[0]===b.to[0]&&a.to[1]===b.to[1]&&(a.promotion||null)===(b.promotion||null)}
function findMoveByUci(state,uci){return legalMoves(state).find(m=>moveUci(m)===uci)}
function sanFor(state,move){
 const b=state.board,[fr,fc]=move.from,[tr,tc]=move.to,p=b[fr][fc],type=p[1];
 if(move.castle){const base=move.castle==='K'?'O-O':'O-O-O';const x=cloneState(state);applyRaw(x,move);return base+(inCheck(x,x.turn)?(legalMoves(x).length?'+' :'#'):'');}
 let san='';
 if(type!=='P'){
  san+=type;
  const others=legalMoves(state).filter(m=>m.to[0]===tr&&m.to[1]===tc&&b[m.from[0]][m.from[1]][1]===type&&!sameMove(m,move));
  if(others.length){const sameFile=others.some(m=>m.from[1]===fc),sameRank=others.some(m=>m.from[0]===fr);if(!sameFile)san+=FILES[fc];else if(!sameRank)san+=(8-fr);else san+=FILES[fc]+(8-fr);}
 }else if(b[tr][tc]||move.ep)san+=FILES[fc];
 if(b[tr][tc]||move.ep)san+='x';san+=coordName(move.to);if(move.promotion)san+='='+move.promotion;
 const x=cloneState(state);applyRaw(x,move);if(inCheck(x,x.turn))san+=legalMoves(x).length?'+':'#';
 return san;
}
function playMove(state,move){
 const san=sanFor(state,move),uci=moveUci(move);applyRaw(state,move);state.history.push(uci);state.san.push(san);return {san,uci};
}
function gameOver(state){const moves=legalMoves(state);if(moves.length===0)return inCheck(state,state.turn)?'checkmate':'stalemate';if(state.halfmove>=100)return 'fifty-move draw';return null;}

function emptyState(turn='w') {
  const s=initialState();
  s.board=Array.from({length:8},()=>Array(8).fill(null));
  s.board[7][4]='wK'; s.board[0][4]='bK';
  s.turn=turn; s.castle={wK:false,wQ:false,bK:false,bQ:false}; s.ep=null;
  s.history=[];s.san=[];s.ratings=[];s.halfmove=0;s.fullmove=1;
  return s;
}
function has(s,uci){return !!findMoveByUci(s,uci);}
let passed=0;
function test(name,fn){fn();passed++;console.log('✓ '+name);}
test('initial position has 20 legal moves',()=>assert.equal(legalMoves(initialState()).length,20));
test('pawn advances one square',()=>assert.ok(has(initialState(),'e2e3')));
test('pawn advances two squares from its start',()=>assert.ok(has(initialState(),'e2e4')));
test('pawn cannot advance three squares',()=>assert.ok(!has(initialState(),'e2e5')));
test('pawn cannot capture straight ahead',()=>{const s=emptyState();s.board[6][4]='wP';s.board[5][4]='bN';assert.ok(!has(s,'e2e3'));});
test('pawn cannot move diagonally into an empty square without en passant',()=>{const s=emptyState();s.board[6][4]='wP';assert.ok(!has(s,'e2d3'));});
test('pawn captures an enemy diagonally',()=>{const s=emptyState();s.board[6][4]='wP';s.board[5][3]='bN';assert.ok(has(s,'e2d3'));});
test('pawn cannot capture its own piece diagonally',()=>{const s=emptyState();s.board[6][4]='wP';s.board[5][3]='wN';assert.ok(!has(s,'e2d3'));});
test('knight jumps over occupied squares',()=>{const s=initialState();assert.ok(has(s,'g1f3'));});
test('bishop is blocked by a pawn',()=>{const s=initialState();assert.ok(!has(s,'f1c4'));});
test('rook is blocked by its own pawn',()=>{const s=initialState();assert.ok(!has(s,'a1a3'));});
test('queen is blocked by its own pawn',()=>{const s=initialState();assert.ok(!has(s,'d1d3'));});
test('king cannot move into an attacked square',()=>{const s=emptyState();s.board[0][0]='bK';s.board[0][4]='bR';assert.ok(!has(s,'e1e2'));});
test('king cannot capture the opposing king',()=>{const s=emptyState();s.board[6][4]='wK';s.board[5][4]='bK';s.turn='w';assert.ok(!has(s,'e2e3'));});
test('castling becomes legal after path is clear',()=>{const s=emptyState();s.castle.wK=true;s.board[7][7]='wR';assert.ok(has(s,'e1g1'));});
test('castling is prohibited through an attacked square',()=>{const s=emptyState();s.castle.wK=true;s.board[7][7]='wR';s.board[0][5]='bR';assert.ok(!has(s,'e1g1'));});
test('en passant capture is available when the target is recorded',()=>{const s=emptyState();s.board[3][4]='wP';s.board[3][3]='bP';s.ep={r:2,c:3};assert.ok(has(s,'e5d6'));});
test('promotion offers queen, rook, bishop and knight',()=>{const s=emptyState();s.board[1][0]='wP';const moves=legalMoves(s).filter(m=>moveUci(m).startsWith('a7a8'));assert.deepEqual(moves.map(m=>m.promotion).sort(),['B','N','Q','R']);});
test('checkmate is detected',()=>{const s=emptyState('b');s.board=Array.from({length:8},()=>Array(8).fill(null));s.board[0][7]='bK';s.board[2][5]='wK';s.board[1][6]='wQ';assert.equal(gameOver(s),'checkmate');});
test('stalemate is detected',()=>{const s=emptyState('b');s.board=Array.from({length:8},()=>Array(8).fill(null));s.board[0][7]='bK';s.board[1][5]='wK';s.board[2][6]='wQ';assert.equal(gameOver(s),'stalemate');});
console.log(`\n${passed} chess-engine regression tests passed.`);
