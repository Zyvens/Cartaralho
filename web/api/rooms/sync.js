'use strict';
// Authenticated, read-only recovery snapshot for players whose realtime
// subscription was interrupted. Hands remain private in /api/game/hand.
const{withErrors,ok,fail,requireMethod}=require('../../lib/http');
const{requireUser}=require('../../lib/auth');
const roomStore=require('../../lib/roomStore'),gameManager=require('../../lib/gameManager'),advanced=require('../../lib/advancedRoundEngine'),roomConfig=require('../../lib/roomConfigP7'),advancedRewards=require('../../lib/advancedRewards'),matchLoot=require('../../lib/matchLoot');
const{getMinimumGrace,publicEconomy}=require('../../lib/roomEvents'),{GAME_STATES}=require('../../lib/constants'),{sql}=require('../../lib/db');
module.exports=withErrors(async(req,res)=>{
 if(!requireMethod(req,res,'GET'))return;
 const user=await requireUser(req,res);if(!user)return;
 const code=String(req.query?.code||'').trim().toUpperCase();
 if(!code)return fail(res,400,'code é obrigatório.');
 const room=await roomStore.loadRoom(code);if(!room)return fail(res,404,'Sala não encontrada.');
 const player=room.players.get(String(user.id));if(!player||player.active===false)return fail(res,403,'Jogador não está ativo na sala.');
 const r=room.currentRound,isV2=advanced.isV2(r),scores=gameManager.getScoresForRoom(room);
 const progress=r?(isV2?advanced.progress(room):{received:r.submissions?.size||0,expected:room.playerOrder.filter(id=>id!==r.hostId&&room.players.get(id)?.active!==false&&room.players.get(id)?.connected!==false).length}):{received:0,expected:0};
 let result=null,gameOver=null;
 if(r&&room.state===GAME_STATES.RESULTADO_RODADA&&r.winnerId){
  const winner=room.players.get(String(r.winnerScoringUserId||r.winnerId)),source=room.players.get(String(r.winnerId));
  result={roundNumber:r.number,blackCard:r.blackCard,winnerCard:r.winnerCard,winnerCards:r.winnerCards||null,winnerNickname:winner?.nickname||source?.nickname||'Jogador',responseAuthorNickname:source?.nickname||null,scores,resultReadyAt:r.resultReadyAt||null,gameOver:false};
 }
 if(room.state===GAME_STATES.FINALIZADA){
  const ranking=gameManager.calculateRanking(room),prepared=isV2&&process.env.ECONOMY_SETTLEMENTS_ENABLED!=='false'?await advancedRewards.existingPrepared(room.code):null,finalRewardWindow=prepared?.raid||null;
  const history=finalRewardWindow?null:await sql`SELECT 1 FROM match_history WHERE room_code=${room.code} LIMIT 1`;
  if(finalRewardWindow||history?.length)gameOver={message:'O jogo acabou!',ranking,winnerNickname:ranking[0]?.nickname||'Jogador',matchId:room.code,lootEnabled:matchLoot.enabled(),advancedRoundEngine:isV2,finalRewardWindow,economy:publicEconomy(prepared),rewardConfigSnapshot:room.rewardConfigSnapshot||null};
 }
 ok(res,{code:room.code,revision:room.revision,state:room.state,config:roomConfig.publicConfig(room),players:gameManager.getPlayerList(room),roundNumber:r?.number||0,submissionCount:progress.received,totalExpected:progress.expected,minimumGrace:getMinimumGrace(room),result,gameOver});
});
