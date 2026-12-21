// Include only in androidTest. The test owns launch, reset and teardown.
package laguna

import org.json.JSONArray
import org.json.JSONObject

interface LagunaDriver {
    fun perform(action: String, inputJSON: String)
    fun simulate(action: String, inputJSON: String): Unit = error("Unbound simulation: $action")
    fun screen(): String
    fun availableActions(): Set<String> = error("Missing action observations")
    fun assertField(field: String, expectedJSON: String): Unit = error("Unbound field: $field")
}

object LagunaRunner {
    private fun JSONArray.ids() = (0 until length()).map { getString(it) }.toSet()

    fun run(json: String, name: String, driver: LagunaDriver) {
        val plan = JSONObject(json)
        require(plan.getString("format") == "laguna.native.v1") { "Unsupported native plan" }
        val journeys = plan.getJSONArray("journeys")
        val journey = (0 until journeys.length()).map { journeys.getJSONObject(it) }
            .singleOrNull { it.getString("name") == name } ?: error("Missing or duplicate journey: $name")
        val steps = journey.getJSONArray("checkpoints")
        require(steps.length() >= 2) { "Empty journey: $name" }
        for (index in 0 until steps.length()) {
            val point = steps.getJSONObject(index)
            val label = "$name, step $index (${point.optString("action", "start")})"
            try {
                if (index > 0) {
                    val action = point.getString("action")
                    val input = point.getString("input")
                    if (point.getBoolean("simulation")) driver.simulate(action, input)
                    else driver.perform(action, input)
                }
                val screen = driver.screen()
                val expected = point.getString("screen")
                check(screen == expected) { "Expected $expected, saw $screen" }
                val available = point.getJSONArray("available").ids()
                val unavailable = point.getJSONArray("unavailable").ids()
                val actions = if (point.has("actions")) point.getJSONArray("actions").ids() else null
                if (actions != null || available.isNotEmpty() || unavailable.isNotEmpty()) {
                    val actual = driver.availableActions()
                    val missing = (actions ?: available) - actual
                    val extra = if (actions == null) actual.intersect(unavailable) else actual - actions
                    check(missing.isEmpty() && extra.isEmpty()) { "Missing $missing, unexpected $extra" }
                }
                val fields = point.getJSONObject("fields")
                for (field in fields.keys().asSequence().sorted()) driver.assertField(field, fields.getString(field))
            } catch (e: Exception) {
                throw AssertionError("$label: ${e.message}", e)
            } catch (e: AssertionError) {
                throw AssertionError("$label: ${e.message}", e)
            }
        }
    }
}
