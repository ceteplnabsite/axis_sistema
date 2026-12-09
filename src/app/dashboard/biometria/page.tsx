import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import BiometriaClient from "./BiometriaClient"
import { listarLeitores, listarTurmas } from "./actions"

export const metadata = { title: 'Áxis - Biometria' }
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export default async function BiometriaPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (!session.user.isSuperuser && !session.user.isDirecao) redirect("/dashboard")
  const [leitores, turmas] = await Promise.all([listarLeitores(), listarTurmas()])
  return <BiometriaClient leitoresIniciais={leitores} turmas={turmas} />
}
