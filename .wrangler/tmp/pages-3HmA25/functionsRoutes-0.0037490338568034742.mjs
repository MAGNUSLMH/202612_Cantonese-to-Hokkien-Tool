import { onRequest as __api_translate_js_onRequest } from "C:\\Users\\Magnus Law\\Documents\\ma_hoh_tasks\\202612_Hokkien\\app\\functions\\api\\translate.js"
import { onRequest as __api_tts_js_onRequest } from "C:\\Users\\Magnus Law\\Documents\\ma_hoh_tasks\\202612_Hokkien\\app\\functions\\api\\tts.js"

export const routes = [
    {
      routePath: "/api/translate",
      mountPath: "/api",
      method: "",
      middlewares: [],
      modules: [__api_translate_js_onRequest],
    },
  {
      routePath: "/api/tts",
      mountPath: "/api",
      method: "",
      middlewares: [],
      modules: [__api_tts_js_onRequest],
    },
  ]