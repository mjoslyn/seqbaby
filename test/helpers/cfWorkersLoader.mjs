// Lets a Durable Object module run under node --test: `cloudflare:workers`
// resolves to a stand-in DurableObject that keeps ctx and env, as the real one does.
export async function resolve(specifier, context, next) {
  if (specifier === "cloudflare:workers") return { url: "data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }", shortCircuit: true };
  return next(specifier, context);
}
