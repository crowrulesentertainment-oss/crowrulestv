import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createNetworkAdminHandler } from "./handler.ts";

Deno.serve(createNetworkAdminHandler(createClient, Deno.env));
