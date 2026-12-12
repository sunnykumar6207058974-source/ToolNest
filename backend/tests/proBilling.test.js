import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {openDatabase} from '../db/connection.js';
import {runMigrations} from '../db/migrate.js';
import {createProService,signatureValid,hasPro,validateAsset} from '../routes/proRoutes.js';
test('billing signatures use exact raw bytes and reject forgery; access expires',()=>{
 const body=Buffer.from('{"id": 1}'),secret='webhook-test';
 const signature=crypto.createHmac('sha256',secret).update(body).digest('hex');
 assert.equal(signatureValid(body,signature,secret),true);
 assert.equal(signatureValid(Buffer.from('{"id":1}'),signature,secret),false);
 assert.equal(signatureValid(body,'bad',secret),false);
 assert.equal(hasPro({status:'authenticated',current_end:Date.now()/1000+1000}),false);
 assert.equal(hasPro({status:'active',current_end:1}),false);
 assert.throws(()=>validateAsset('brand',{logo:'data:image/svg+xml;base64,xxx'}));
 assert.throws(()=>validateAsset('recipe',{version:1,sizes:[]}));
});
test('webhook reconciles provider state, rejects bad signatures, and deduplicates delivery',async()=>{
 const db=openDatabase(':memory:');runMigrations(db);
 try{
 db.prepare("INSERT INTO users VALUES ('u','Owner','owner@test.test','hash','free','now','now')").run();
 db.prepare("INSERT INTO pro_workspaces VALUES ('w','u','Workspace')").run();
 db.prepare("INSERT INTO pro_billing VALUES ('w','sub_test','none',0,0)").run();
 let calls=0;let providerStatus='active';
 const env={RAZORPAY_KEY_ID:'test',RAZORPAY_KEY_SECRET:'secret',RAZORPAY_PLAN_ID:'plan_test',RAZORPAY_WEBHOOK_SECRET:'webhook'};
 const service=createProService(db,env,async()=>{calls++;return {ok:true,json:async()=>({id:'sub_test',plan_id:'plan_test',status:providerStatus,current_end:Math.floor(Date.now()/1000)+1000})};});
 const body=Buffer.from(JSON.stringify({payload:{subscription:{entity:{id:'sub_test',status:'cancelled'}}}}));
 let eventId='event_1';let sig=crypto.createHmac('sha256','webhook').update(body).digest('hex');
 const req={body,get:k=>k==='x-razorpay-signature'?sig:eventId};
 const res={code:200,status(n){this.code=n;return this;},json(v){return v;}};
 await service.webhook(req,res);assert.equal(calls,1);assert.equal(db.prepare('SELECT status FROM pro_billing').get().status,'active');
 await service.webhook(req,res);assert.equal(calls,1);
 providerStatus='halted';eventId='event_2';await service.webhook(req,res);assert.equal(hasPro(db.prepare('SELECT * FROM pro_billing').get()),false);
 sig='0'.repeat(64);await service.webhook(req,res);assert.equal(res.code,400);assert.equal(calls,2);
 }finally{db.close();}
});

test('one-time order checkout, verification, replay protection, and webhook capture activate Pro cleanly',async()=>{
 const express=(await import('express')).default;
 const http=(await import('node:http')).default;
 const {PassThrough}=await import('node:stream');
 const {errorHandler}=await import('../middleware/errorHandler.js');
 const dispatch=(app,method,urlPath,body=undefined,headers={})=>new Promise((resolve,reject)=>{
  const socket=new PassThrough();
  Object.assign(socket,{remoteAddress:'127.0.0.1',encrypted:false,destroy(){socket.end();}});
  const req=new http.IncomingMessage(socket);
  req.method=method;req.url=urlPath;req.headers={host:'127.0.0.1:4000',...headers};
  if(body!==undefined){
   const raw=Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body),'utf8');
   if(!req.headers['content-type']) req.headers['content-type']='application/json';
   req.headers['content-length']=String(raw.length);
   req.push(raw);
  }
  req.push(null);
  const res=new http.ServerResponse(req);
  const chunks=[];let settled=false;
  res.assignSocket(socket);
  res.write=c=>{chunks.push(Buffer.isBuffer(c)?c:Buffer.from(c));return true;};
  res.end=c=>{if(c)chunks.push(Buffer.isBuffer(c)?c:Buffer.from(c));if(!settled){settled=true;const text=Buffer.concat(chunks).toString('utf8');resolve({status:res.statusCode,data:text?JSON.parse(text):null});}return res;};
  try{app(req,res,e=>{if(e&&!settled){settled=true;reject(e);}});}catch(e){if(!settled){settled=true;reject(e);}}
 });
 const db=openDatabase(':memory:');runMigrations(db);
 try{
  db.prepare("INSERT INTO users VALUES ('u','Owner','owner@test.test','hash','free','now','now')").run();
  db.prepare("INSERT INTO users VALUES ('other','Other','other@test.test','hash','free','now','now')").run();
  db.prepare("INSERT INTO pro_workspaces VALUES ('w','u','Workspace')").run();
  db.prepare("INSERT INTO pro_members VALUES ('w','u','owner')").run();
  db.prepare("INSERT INTO pro_billing VALUES ('w','sub_abandoned','created',0,0)").run();

  let orderCreates=0;
  let paymentStatus='captured';
  let captureCalls=0;
  const env={RAZORPAY_KEY_ID:'rzp_test_123',RAZORPAY_KEY_SECRET:'secret_test',RAZORPAY_PLAN_ID:'plan_test',RAZORPAY_WEBHOOK_SECRET:'wh_secret'};
  const transport=async(url,opts={})=>{
   if(url.endsWith('/plans/plan_test')) return {ok:true,json:async()=>({id:'plan_test',period:'monthly',interval:1,item:{amount:10000,currency:'INR'}})};
   if(url.endsWith('/subscriptions/sub_abandoned')) return {ok:true,json:async()=>({id:'sub_abandoned',plan_id:'plan_test',status:'created',current_end:0})};
   if(url.endsWith('/orders')&&opts.method==='POST'){
    orderCreates++;
    const body=JSON.parse(opts.body);
    assert.equal(body.amount,10000);
    assert.equal(body.currency,'INR');
    return {ok:true,json:async()=>({id:'order_upi_'+orderCreates,amount:10000,currency:'INR',status:'created'})};
   }
   if(url.endsWith('/orders/order_upi_1')) return {ok:true,json:async()=>({id:'order_upi_1',status:'created'})};
   if(url.endsWith('/payments/pay_upi_1')) return {ok:true,json:async()=>({id:'pay_upi_1',order_id:'order_upi_1',amount:10000,currency:'INR',status:paymentStatus,method:'upi'})};
   if(url.endsWith('/payments/pay_upi_1/capture')){captureCalls++;return {ok:true,json:async()=>({id:'pay_upi_1',order_id:'order_upi_1',amount:10000,currency:'INR',status:'captured',method:'upi'})};}
   if(url.endsWith('/payments/pay_upi_2')) return {ok:true,json:async()=>({id:'pay_upi_2',order_id:'order_upi_2',amount:10000,currency:'INR',status:'captured',method:'upi'})};
   return {ok:false,json:async()=>({})};
  };

  const service=createProService(db,env,transport);
  const app=express();
  app.use((req,_res,next)=>{req.user={id:'u',name:'Owner',email:'owner@test.test'};next();});
  app.post('/api/billing/razorpay/webhook',express.raw({type:'application/json'}),service.webhook);
  app.use(express.json());
  app.use('/api/pro',service.router);
  app.use(errorHandler);

  const firstOrder=await dispatch(app,'POST','/api/pro/w/order-checkout');
  assert.equal(firstOrder.status,200);
  assert.equal(firstOrder.data.orderId,'order_upi_1');
  assert.equal(firstOrder.data.amount,10000);
  assert.equal(orderCreates,1);

  const reusedOrder=await dispatch(app,'POST','/api/pro/w/order-checkout');
  assert.equal(reusedOrder.status,200);
  assert.equal(reusedOrder.data.orderId,'order_upi_1');
  assert.equal(orderCreates,1);

  const badSig=await dispatch(app,'POST','/api/pro/w/verify-order',{razorpay_order_id:'order_upi_1',razorpay_payment_id:'pay_upi_1',razorpay_signature:'0'.repeat(64)});
  assert.equal(badSig.status,400);

  paymentStatus='authorized';
  const sig=crypto.createHmac('sha256',env.RAZORPAY_KEY_SECRET).update('order_upi_1|pay_upi_1').digest('hex');
  const verified=await dispatch(app,'POST','/api/pro/w/verify-order',{razorpay_order_id:'order_upi_1',razorpay_payment_id:'pay_upi_1',razorpay_signature:sig});
  assert.equal(verified.status,200);
  assert.equal(captureCalls,1);
  assert.equal(verified.data.billing.status,'active');
  assert.equal(verified.data.billing.subscription_id,null);
  const savedEnd=verified.data.billing.current_end;
  assert.ok(savedEnd>Math.floor(Date.now()/1000)+25*86400);

  const list=await dispatch(app,'GET','/api/pro/workspaces');
  assert.equal(list.data.workspaces[0].pro,true);
  assert.equal(list.data.workspaces[0].hasSubscription,false);

  const replay=await dispatch(app,'POST','/api/pro/w/verify-order',{razorpay_order_id:'order_upi_1',razorpay_payment_id:'pay_upi_1',razorpay_signature:sig});
  assert.equal(replay.data.billing.current_end,savedEnd);
  assert.equal((await dispatch(app,'POST','/api/pro/w/order-checkout')).status,409);

  assert.equal((await dispatch(app,'POST','/api/pro/w/checkout')).status,409);
  db.prepare("UPDATE pro_billing SET current_end=1 WHERE workspace_id='w'").run();
  const renewal=await dispatch(app,'POST','/api/pro/w/order-checkout');
  assert.equal(renewal.status,200);
  assert.equal(renewal.data.orderId,'order_upi_2');
  assert.equal(orderCreates,2);

  // Reconcile the new order after the previous one-time pass expires.
  const whBody=Buffer.from(JSON.stringify({payload:{payment:{entity:{id:'pay_upi_2',order_id:'order_upi_2'}}}}));
  const whSig=crypto.createHmac('sha256',env.RAZORPAY_WEBHOOK_SECRET).update(whBody).digest('hex');
  const whRes=await dispatch(app,'POST','/api/billing/razorpay/webhook',whBody,{'x-razorpay-signature':whSig,'x-razorpay-event-id':'evt_order_2'});
  assert.equal(whRes.status,200);
  assert.equal(hasPro(db.prepare('SELECT * FROM pro_billing WHERE workspace_id=?').get('w')),true);
  assert.equal(db.prepare('SELECT status,payment_id FROM pro_orders WHERE id=?').get('order_upi_2').status,'paid');
 }finally{db.close();}
});

test('public plan endpoint returns live pricing and webhook uses plan duration after restart',async()=>{
 const express=(await import('express')).default;
 const http=(await import('node:http')).default;
 const {PassThrough}=await import('node:stream');
 const {errorHandler}=await import('../middleware/errorHandler.js');
 const dispatch=(app,method,urlPath,body=undefined,headers={})=>new Promise((resolve,reject)=>{
  const socket=new PassThrough();
  Object.assign(socket,{remoteAddress:'127.0.0.1',encrypted:false,destroy(){socket.end();}});
  const req=new http.IncomingMessage(socket);
  req.method=method;req.url=urlPath;req.headers={host:'127.0.0.1:4000',...headers};
  if(body!==undefined){
   const raw=Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body),'utf8');
   if(!req.headers['content-type']) req.headers['content-type']='application/json';
   req.headers['content-length']=String(raw.length);
   req.push(raw);
  }
  req.push(null);
  const res=new http.ServerResponse(req);
  const chunks=[];let settled=false;
  res.assignSocket(socket);
  res.write=c=>{chunks.push(Buffer.isBuffer(c)?c:Buffer.from(c));return true;};
  res.end=c=>{if(c)chunks.push(Buffer.isBuffer(c)?c:Buffer.from(c));if(!settled){settled=true;const text=Buffer.concat(chunks).toString('utf8');resolve({status:res.statusCode,data:text?JSON.parse(text):null});}return res;};
  try{app(req,res,e=>{if(e&&!settled){settled=true;reject(e);}});}catch(e){if(!settled){settled=true;reject(e);}}
 });
 const db=openDatabase(':memory:');runMigrations(db);
 try{
  db.prepare("INSERT INTO users VALUES ('u','Owner','owner@test.test','hash','free','now','now')").run();
  db.prepare("INSERT INTO pro_workspaces VALUES ('w','u','Workspace')").run();
  db.prepare("INSERT INTO pro_members VALUES ('w','u','owner')").run();
  db.prepare("INSERT INTO pro_billing VALUES ('w',NULL,'none',0,0)").run();
  db.prepare("INSERT INTO pro_orders VALUES ('order_yearly','w',299900,'INR','created',NULL,'now',NULL)").run();

  const env={RAZORPAY_KEY_ID:' rzp_test_trim ',RAZORPAY_KEY_SECRET:' secret_trim ',RAZORPAY_PLAN_ID:' plan_yearly ',RAZORPAY_WEBHOOK_SECRET:' wh_trim ',PRO_WORKSPACE_SEATS:'7'};
  const transport=async(url)=>{
   if(url.endsWith('/plans/plan_yearly')) return {ok:true,json:async()=>({id:'plan_yearly',period:'yearly',interval:1,item:{name:'Pro Annual',amount:299900,currency:'INR'}})};
   if(url.endsWith('/payments/pay_yearly')) return {ok:true,json:async()=>({id:'pay_yearly',order_id:'order_yearly',amount:299900,currency:'INR',status:'captured',method:'upi'})};
   return {ok:false,json:async()=>({})};
  };

  // Fresh service instance has empty cachedPlan before webhook arrives
  const service=createProService(db,env,transport);
  const app=express();
  app.post('/api/billing/razorpay/webhook',express.raw({type:'application/json'}),service.webhook);
  app.get('/api/pro/plan',service.planInfo);
  app.use(errorHandler);

  const whBody=Buffer.from(JSON.stringify({payload:{payment:{entity:{id:'pay_yearly',order_id:'order_yearly'}}}}));
  const whSig=crypto.createHmac('sha256','wh_trim').update(whBody).digest('hex');
  const whRes=await dispatch(app,'POST','/api/billing/razorpay/webhook',whBody,{'x-razorpay-signature':whSig,'x-razorpay-event-id':'evt_yearly_1'});
  assert.equal(whRes.status,200);
  const billingRow=db.prepare('SELECT * FROM pro_billing WHERE workspace_id=?').get('w');
  assert.equal(billingRow.status,'active');
  assert.ok(billingRow.current_end>Math.floor(Date.now()/1000)+300*86400);

  const planRes=await dispatch(app,'GET','/api/pro/plan');
  assert.equal(planRes.status,200);
  assert.equal(planRes.data.enabled,true);
  assert.equal(planRes.data.seats,7);
  assert.equal(planRes.data.plan.amount,299900);
  assert.equal(planRes.data.plan.period,'yearly');
  assert.equal(planRes.data.plan.testMode,true);
  assert.equal(planRes.data.plan.totalCycles,120);
 }finally{db.close();}
});
