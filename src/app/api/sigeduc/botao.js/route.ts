// Leitor do botão "Enviar ao Áxis": o favorito carrega este script a cada clique (atualiza sozinho).
// Público e sem dados: só o código que LÊ a tela do SIGEduc e manda para a aba do Áxis.
import { scriptLeitorSigeduc } from '@/lib/sigeduc'

export const dynamic = 'force-dynamic'

export function GET(request: Request) {
  const origem = new URL(request.url).origin
  return new Response(scriptLeitorSigeduc(origem), {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
