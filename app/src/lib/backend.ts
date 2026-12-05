import { createClient } from "@aws-amplifygen3/backend-client-js";

// One client per page load. The app root must create it: a GitHub sign-in comes back to
// "/" with a one-time code that this client exchanges for the session.
let client: ReturnType<typeof createClient> | null = null;

export function backend() {
  if (!client) {
    client = createClient(
      process.env.AMPLIFY_BACKEND_URL!,
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!,
    );
  }
  return client;
}
