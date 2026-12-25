import http from "node:http";import { createRequire } from "node:module";
const jose=createRequire(process.cwd()+"/apps/api/package.json")("jose");
const {publicKey,privateKey}=await jose.generateKeyPair("ES256",{extractable:true});const jwk={...await jose.exportJWK(publicKey),kid:"k",alg:"ES256",use:"sig",key_ops:["verify"]};
const token=async(A0)=>{const A=A0||"0193a8f0-0d00-7000-8000-0000000000c2";const now=Math.floor(Date.now()/1000);const user={id:A,email:A0?"coach@example.com":"alex@example.com",aud:"authenticated",role:"authenticated",app_metadata:{},user_metadata:{},created_at:"2026-01-01T00:00:00Z"};
const t=await new jose.SignJWT({role:"authenticated",email:user.email,session_id:"s"}).setProtectedHeader({alg:"ES256",kid:"k",typ:"JWT"}).setSubject(A).setIssuer("http://localhost:5990/auth/v1").setAudience("authenticated").setIssuedAt().setExpirationTime("2h").sign(privateKey);
return{access_token:t,token_type:"bearer",expires_in:7200,expires_at:now+7200,refresh_token:A0?"coach@":"r",user}};
http.createServer((q,r)=>{const b=[];q.on("data",c=>b.push(c));q.on("end",async()=>{r.setHeader("access-control-allow-origin","*");r.setHeader("access-control-allow-headers","*, authorization, content-type, apikey, x-client-info, x-supabase-api-version");r.setHeader("access-control-allow-methods","*");
if(q.method==="OPTIONS"){r.statusCode=204;return r.end()}r.setHeader("content-type","application/json");
if(q.url.includes("jwks"))return r.end(JSON.stringify({keys:[jwk]}));
if(q.url.startsWith("/auth/v1/token"))return r.end(JSON.stringify(await token(Buffer.concat(b).toString().includes("coach@")?"0193a8f0-0d00-7000-8000-0000000000c1":0)));
if(q.url.startsWith("/auth/v1/user"))return r.end(JSON.stringify((await token()).user));
if(q.url.startsWith("/auth")){r.statusCode=204;return r.end()}
const up=await fetch("http://localhost:4000"+q.url,{method:q.method,headers:{authorization:q.headers.authorization??"","content-type":"application/json"},body:["GET","HEAD"].includes(q.method)?undefined:Buffer.concat(b)});r.statusCode=up.status;r.end(Buffer.from(await up.arrayBuffer()));})}).listen(5990);
