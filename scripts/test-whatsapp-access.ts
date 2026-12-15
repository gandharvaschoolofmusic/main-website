import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { authorizeWhatsApp, bootstrapOwner, changeAccess } from "../src/lib/whatsapp/access";
import { can, permissions, type Permission } from "../src/lib/whatsapp/permissions";

async function run() {
  const pg = await PGlite.create();
  await pg.exec(`CREATE TABLE "User" ("id" text primary key, "email" text unique, "role" text,
    "isActive" boolean default true, "emailVerified" timestamp default now());
    INSERT INTO "User" ("id","email","role") VALUES
    ('o','o@test.local','ADMIN'),('a','a@test.local','TEACHER'),('e','e@test.local','STUDENT'),
    ('x','x@test.local','ADMIN');
    UPDATE "User" SET "emailVerified"=NULL WHERE id='x';`);
  await pg.exec(readFileSync("prisma/migrations/20261215090000_whatsapp_access/migration.sql","utf8"));
  const server = new PGLiteSocketServer({db:pg,host:"127.0.0.1",port: 55439});
  await server.start();
  const db = new PrismaClient({adapter:new PrismaPg({connectionString:"postgresql://postgres@127.0.0.1:55439/postgres",max:1})});
  try {
    const login = async (id:string) => ({id, whatsAppVersion:(await db.whatsAppMember.findUniqueOrThrow({where:{userId:id}})).sessionVersion});
    for (const key of Object.keys(permissions) as Permission[]) {
      assert.equal(can("OWNER",key),true);
      assert.equal(can("ADMIN",key),!["reveal","deleteContact","manage"].includes(key));
      assert.equal(can("EXECUTIVE",key),["chat","organize","country","sendTemplate","ownReports"].includes(key));
      assert.equal(can(null,key),false);
    }
    await assert.rejects(bootstrapOwner(db,"a"),/administrator/);
    await bootstrapOwner(db,"o@test.local");
    await assert.rejects(bootstrapOwner(db,"x"),/already exists/);
    const owner=await login("o");
    await assert.rejects(changeAccess(db,owner,{email:"x@test.local",action:"ADMIN"}),/permission/);
    await changeAccess(db,owner,{email:"a@test.local",action:"ADMIN"});
    await changeAccess(db,owner,{email:"e@test.local",action:"EXECUTIVE"});
    const admin=await login("a"), exec=await login("e");
    await assert.rejects(authorizeWhatsApp(db,exec,"settings"),/permission/);
    await assert.rejects(authorizeWhatsApp(db,admin,"reveal"),/permission/);
    await assert.rejects(changeAccess(db,admin,{userId:"e",action:"ADMIN"}),/permission/);
    await assert.rejects(changeAccess(db,owner,{userId:"o",action:"REMOVE"}),/permission/);
    await changeAccess(db,admin,{userId:"e",action:"SIGN_OUT"});
    await assert.rejects(authorizeWhatsApp(db,exec,"chat"),/permission/);
    assert.equal(await authorizeWhatsApp(db,await login("e"),"chat"),"EXECUTIVE");
    await changeAccess(db,owner,{userId:"a",action:"EXECUTIVE"});
    await assert.rejects(authorizeWhatsApp(db,admin,"settings"),/permission/);
    await changeAccess(db,owner,{userId:"e",action:"REMOVE"});
    assert.equal(await db.whatsAppMember.count(),2);
    assert.equal(await db.whatsAppAccessEvent.count(),6);
    await pg.exec(`UPDATE "User" SET "isActive"=false WHERE id='o'`);
    await assert.rejects(authorizeWhatsApp(db,owner,"chat"),/permission/);
    console.log("WhatsApp access tests passed");
  } finally {
    await db.$disconnect();
    await server.stop();
    await pg.close();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1});
