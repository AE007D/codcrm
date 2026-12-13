import { sourceRouter } from "@/lib/orderAssignment";
import { NextResponse } from "next/server";
import { getRequestUser } from "@/lib/getRequestUser";
import { supabase } from "@/lib/supabase";
import { commissionId } from "@/lib/orderCommissions";

export const maxDuration = 60;
export async function POST(request: Request) {
  const user = await getRequestUser();
  if (!user || user.role !== "admin" || request.headers.get("content-type") !== "application/json") return NextResponse.json({error:"Admin requis"},{status:403});
  const w = user.workspaceId;
  const [settings,products,users] = await Promise.all([
    supabase.from("crm_settings").select("settings").eq("workspace_id",w).single(),
    supabase.from("crm_products").select("id,name").eq("owner_id",w),
    supabase.from("crm_users").select("id,name,role,active").eq("workspace_id",w)
  ]);
  if (!settings.data?.settings || !products.data || !users.data || products.data.length >= 1000) return NextResponse.json({error:"Configuration indisponible"},{status:503});
  const config = settings.data.settings;
  const payments: {id:string;message:string;agent_id:string;status:string}[] = [];
  for (let i=0;;i+=500) {
    const {data,error} = await supabase.from("crm_payment_requests").select("id,message,agent_id,status").eq("workspace_id",w).order("id").range(i,i+499);
    if (error) return NextResponse.json({error:"Lecture commissions"},{status:503});
    payments.push(...data);
    if(data.length<500) break;
  }
  const pending: {id:string;workspace_id:string;agent_id:string;agent_name:string;amount:number;status:string;message:string;created_at:string}[] = [];
  const route=sourceRouter(users.data);
  let linked=0, reassigned=0;
  const review:string[]=[];
  for (let i=0;;i+=500) {
    const {data,error} = await supabase.from("crm_orders").select("id,order_number,product,source,received_at").eq("workspace_id",w).eq("status","livré").eq("carrier_name","eagle").gte("received_at","2026-12-05T00:00:00Z").order("id").range(i,i+499);
    if(error) return NextResponse.json({error:"Lecture commandes"},{status:503});
    for(const o of data) {
      const name=String(o.product??"").trim();
      const number=String(o.order_number??"").trim();
      const id=commissionId(w,o.id);
      const link=config.orderCommissionRequests?.[o.id];
      const matches=products.data.filter(p=>p.name.trim().toLowerCase()===name.toLowerCase());
      const rule=matches.length===1 ? config.productCommissions?.[matches[0].id] : undefined;
      const target=route(o.source,o.received_at);
      const owner=target?.agentId || config.orderAssignments?.[o.id]?.agentId || rule?.agentId;
      const member=users.data.find(u=>u.id===owner && u.active && u.role!=="viewer");
      const existing=payments.filter(p=>p.id===id || p.id===link);
      const msg="Commission · "+name+" · "+number;
      if(existing.length===1 && owner && existing[0].agent_id===owner && existing[0].status!=="rejected") {linked++;continue;}
      const legacy=payments.some(p=>p.message?.trim().toLowerCase()===("Commission · "+name).toLowerCase() || (number && p.message?.startsWith("Commission · ") && p.message.endsWith(" · "+number)));
      if(target && existing.length===1 && existing[0].id===id && existing[0].status==="pending" && existing[0].message===msg && (!link || link===id) && number) {
        const {data,error}=await supabase.from("crm_payment_requests").update({agent_id:target.agentId,agent_name:target.agentName})
          .eq("workspace_id",w).eq("id",id).eq("status","pending").eq("agent_id",existing[0].agent_id).eq("message",msg).select("id");
        if(!error && data.length===1) {reassigned++;linked++;continue;}
        review.push(number);continue;
      }
      const amount=Number(rule?.commissionAmount);
      if(existing.length || link || legacy || !member || !Number.isFinite(amount) || amount<=0 || !name || !number) {review.push(number||o.id);continue;}
      pending.push({id,workspace_id:w,agent_id:owner,agent_name:member.name,amount,status:"pending",message:msg,created_at:new Date().toISOString()});
    }
    if(data.length<500) break;
  }
  let created=0;
  for(let i=0;i<pending.length;i+=100){
    const {data,error}=await supabase.from("crm_payment_requests").upsert(pending.slice(i,i+100),{onConflict:"id",ignoreDuplicates:true}).select("id");
    if(error) return NextResponse.json({error:"Enregistrement commissions"},{status:503});
    created+=data.length;
  }
  return NextResponse.json({created,linked,reassigned,review});
}
