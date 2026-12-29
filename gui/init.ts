import { mountPlugin } from "./core/runtime"
import { blueprint } from "./blueprint"
import { adapter } from "./adapter"

export default mountPlugin(blueprint, adapter)
