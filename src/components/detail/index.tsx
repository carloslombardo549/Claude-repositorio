import type { FC } from "react";
import type { Ctx } from "@/lib/auth";
import { LeadDetail, CustomerDetail } from "./crm";
import { CampaignDetail, CommunicationDetail, AppointmentDetail, FormDetail, JobDetail, RuleDetail } from "./comms";
import { PriceItemDetail, QuoteDetail, TemplateDetail } from "./quote";
import { IncidentDetail, OrderDetail, WorkDetail } from "./work";
import { DocumentDetail } from "./document";

export type DetailProps = { ctx: Ctx; row: any; members: Map<string, string>; sp: Record<string, string | undefined> };
export const DETAIL: Record<string, FC<DetailProps>> = {
  leads: LeadDetail, clientes: CustomerDetail, comunicaciones: CommunicationDetail, campanas: CampaignDetail, automatizaciones: RuleDetail, trabajos: JobDetail, agenda: AppointmentDetail, formularios: FormDetail,
  presupuestos: QuoteDetail, partidas: PriceItemDetail, "plantillas-presupuesto": TemplateDetail, obras: WorkDetail, pedidos: OrderDetail, incidencias: IncidentDetail, documentos: DocumentDetail,
};
