import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createViewerSessionHandler } from "./handler.ts";
Deno.serve(createViewerSessionHandler(createClient, Deno.env));
