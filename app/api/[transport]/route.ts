import { createMcpHandler } from 'mcp-handler'
import { registerServer } from '@/lib/mcp/register-server'

export const runtime = 'nodejs'

const handler = createMcpHandler(
    (server) => {
        registerServer(server)
    },
    {},
    {
        basePath: '/api',
        maxDuration: 60,
        verboseLogs: true,
        disableSse: true
    }
)

export { handler as GET, handler as POST, handler as DELETE }
