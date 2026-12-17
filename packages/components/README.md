# @aacpc/components

React 19 + shadcn/ui (React Aria) components used by AACPC, including chat, tool, plan, permission and
elicitation primitives.

```bash
npm i @aacpc/components
```

```tsx
import { AcpChatView, cn } from "@aacpc/components";
import "@aacpc/components/styles.css";
```

Subpath exports mirror the source layout:

```tsx
import { Button } from "@aacpc/components/ui/button";
import { cn } from "@aacpc/components/lib/utils";
```

The package ships compiled ESM + declarations and a Tailwind-compatible `styles.css`. React 19 is a peer
dependency. See the [AACPC repository](https://github.com/agentxis/aacpc) and the official website [aacpc.agentxis.com](https://aacpc.agentxis.com) for the full app.
