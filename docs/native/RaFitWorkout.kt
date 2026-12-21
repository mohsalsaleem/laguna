// Place this method inside RaFit's DefaultTabWalkTest to reuse the isolated
// demo fixture, Compose rule, tab helper and androidx.compose.ui.test imports.
@Test fun lagunaWorkout() {
    val json = InstrumentationRegistry.getInstrumentation().context.assets
        .open("laguna.native.json").bufferedReader().use { it.readText() }
    val controls = mapOf(
        "overview" to "View Workout", "start" to "Start Workout",
        "manage" to "Manage Workout", "begin" to "Begin Session", "move" to "Change Date or Time"
    )
    fun shown(label: String) = compose.onAllNodes(hasText(label, ignoreCase = true))
        .onFirst().isDisplayed()
    val driver = object : laguna.LagunaDriver {
        override fun perform(action: String, inputJSON: String) {
            require(inputJSON == "null")
            if (action == "workoutTab") tab("Workout")
            else compose.onNodeWithText(controls.getValue(action), ignoreCase = true).performClick()
        }

        override fun screen(): String {
            compose.waitForIdle()
            return when {
                shown("Change Date or Time") -> "Manage Workout"
                shown("Begin Session") -> "Workout Overview"
                shown("View Workout") -> "Workout"
                shown("Today's Lineup") || shown("Today’s Lineup") -> "Home"
                else -> error("Unrecognized screen")
            }
        }

        override fun availableActions() = controls.filterValues { label ->
            compose.onAllNodes(hasText(label, ignoreCase = true) and isEnabled() and hasClickAction()).onFirst().isDisplayed()
        }.keys
    }
    laguna.LagunaRunner.run(json, "Inspect a scheduled workout", driver)
}
