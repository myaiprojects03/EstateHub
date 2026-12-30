"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { isUuid, textField } from "@/lib/format";
import { parsePlanInput } from "@/lib/commission";

const DECISIONS = ["approve", "reject", "reopen", "withdraw", "pay"] as const;
type Decision = (typeof DECISIONS)[number];

const DECISION_MESSAGES: Record<Decision, string> = {
  approve: "Commission approved.",
  reject: "Commission rejected.",
  reopen: "Commission reopened and waiting for approval.",
  withdraw: "Approval withdrawn. The commission is waiting for approval again.",
  pay: "Commission marked as paid.",
};

function backToCommission(id: string, params: { error?: string; message?: string }): never {
  const qs = new URLSearchParams();
  if (params.error) qs.set("error", params.error);
  if (params.message) qs.set("message", params.message);
  redirect(`/commissions/${id}?${qs.toString()}`);
}

function backToPlans(params: { error?: string; message?: string }): never {
  const qs = new URLSearchParams();
  if (params.error) qs.set("error", params.error);
  if (params.message) qs.set("message", params.message);
  redirect(`/commissions/plans?${qs.toString()}`);
}

/** Our own rules raise short readable messages; show those and nothing else from the database. */
function friendly(error: { code?: string; message?: string }, fallback: string) {
  if (error.code === "23505") return "A plan with that name already exists.";
  if ((error.code === "23514" || error.code === "42501" || error.code === "P0002") && error.message && error.message.length < 160) {
    return error.message;
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// Finance
// ---------------------------------------------------------------------------

/** Approve, reject, reopen, withdraw or pay. The database checks the role and the step again. */
export async function decideCommission(formData: FormData) {
  await requireRole("finance", "admin");
  const id = textField(formData, "id") ?? "";
  if (!isUuid(id)) redirect("/commissions");

  const action = formData.get("action");
  if (typeof action !== "string" || !(DECISIONS as readonly string[]).includes(action)) {
    backToCommission(id, { error: "Choose what to do with this commission." });
  }
  const decision = action as Decision;

  const note = textField(formData, "note");
  if ((decision === "reject" || decision === "withdraw") && !note) {
    backToCommission(id, { error: "Write a short reason first." });
  }

  const paidOn = textField(formData, "paid_on");
  if (paidOn && !/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) {
    backToCommission(id, { error: "Enter the payment date as a date." });
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_commission", {
    p_commission_id: id,
    p_action: decision,
    p_note: note,
    p_paid_on: decision === "pay" ? paidOn : null,
  });
  if (error) backToCommission(id, { error: friendly(error, "Could not change the commission.") });

  revalidatePath("/commissions");
  revalidatePath(`/commissions/${id}`);
  revalidatePath("/dashboard");
  backToCommission(id, { message: DECISION_MESSAGES[decision] });
}

// ---------------------------------------------------------------------------
// Plans (manager and admin)
// ---------------------------------------------------------------------------

function planFields(formData: FormData) {
  return {
    name: textField(formData, "name") ?? "",
    rate: textField(formData, "rate") ?? "",
    agent_share: textField(formData, "agent_share") ?? "",
    vat_rate: textField(formData, "vat_rate") ?? "",
    vat_mode: textField(formData, "vat_mode") ?? "",
    is_active: formData.get("is_active") === "on" ? "on" : "off",
  };
}

export async function createPlan(formData: FormData) {
  await requireRole("manager", "admin");
  const parsed = parsePlanInput({ ...planFields(formData), is_active: "on" });
  if (!parsed.ok) backToPlans({ error: parsed.errors.join(" ") });

  const supabase = await createClient();
  const { error } = await supabase.from("commission_plans").insert(parsed.data);
  if (error) backToPlans({ error: friendly(error, "Could not create the plan.") });

  revalidatePath("/commissions/plans");
  backToPlans({ message: "Plan created." });
}

export async function updatePlan(formData: FormData) {
  await requireRole("manager", "admin");
  const id = textField(formData, "id") ?? "";
  if (!isUuid(id)) backToPlans({ error: "That plan could not be found." });

  const parsed = parsePlanInput(planFields(formData));
  if (!parsed.ok) backToPlans({ error: parsed.errors.join(" ") });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("commission_plans")
    .update(parsed.data)
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    // The default plan cannot be made inactive (a database rule).
    backToPlans({
      error: error.code === "23514" ? "The default plan must stay active. Make another plan the default first." : friendly(error, "Could not save the plan."),
    });
  }
  if (!data) backToPlans({ error: "That plan could not be found." });

  revalidatePath("/commissions/plans");
  backToPlans({ message: "Plan saved. Commissions already worked out keep the numbers they were worked out with." });
}

export async function makeDefaultPlan(formData: FormData) {
  await requireRole("manager", "admin");
  const id = textField(formData, "id") ?? "";
  if (!isUuid(id)) backToPlans({ error: "That plan could not be found." });

  const supabase = await createClient();
  const { error } = await supabase.rpc("make_default_commission_plan", { p_plan_id: id });
  if (error) backToPlans({ error: friendly(error, "Could not change the default plan.") });

  revalidatePath("/commissions/plans");
  backToPlans({ message: "Default plan changed." });
}

export async function deletePlan(formData: FormData) {
  await requireRole("manager", "admin");
  const id = textField(formData, "id") ?? "";
  if (!isUuid(id)) backToPlans({ error: "That plan could not be found." });

  const supabase = await createClient();
  const { data, error } = await supabase.from("commission_plans").delete().eq("id", id).select("id");
  if (error) backToPlans({ error: "Could not delete the plan." });
  // Row Level Security quietly refuses to delete the default plan.
  if (!data?.length) backToPlans({ error: "The default plan cannot be deleted. Make another plan the default first." });

  revalidatePath("/commissions/plans");
  backToPlans({ message: "Plan deleted. Agents who were on it now use the default plan." });
}

/** Put an agent on a plan, or back on the default plan (empty plan_id). */
export async function assignAgentPlan(formData: FormData) {
  await requireRole("manager", "admin");
  const agentId = textField(formData, "agent_id") ?? "";
  const planId = textField(formData, "plan_id");
  if (!isUuid(agentId) || (planId && !isUuid(planId))) backToPlans({ error: "Choose an agent and a plan." });

  const supabase = await createClient();
  if (!planId) {
    const { error } = await supabase.from("agent_commission_plans").delete().eq("agent_id", agentId);
    if (error) backToPlans({ error: "Could not change the agent's plan." });
  } else {
    // Change the existing choice, or add one if the agent was on the default plan.
    const { data: changed, error } = await supabase
      .from("agent_commission_plans")
      .update({ plan_id: planId })
      .eq("agent_id", agentId)
      .select("agent_id");
    if (error) backToPlans({ error: friendly(error, "Could not change the agent's plan.") });
    if (!changed?.length) {
      const { error: insertError } = await supabase
        .from("agent_commission_plans")
        .insert({ agent_id: agentId, plan_id: planId });
      if (insertError) backToPlans({ error: friendly(insertError, "Could not change the agent's plan.") });
    }
  }

  revalidatePath("/commissions/plans");
  backToPlans({ message: "Agent's plan saved. It applies to deals closed from now on." });
}
