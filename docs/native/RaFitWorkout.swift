import XCTest

@MainActor
final class RaFitLagunaTests: XCTestCase, LagunaDriver {
    private let app = XCUIApplication()
    private let labels = ["overview": "workout-overview", "start": "Start Workout",
                          "manage": "Manage Workout", "begin": "Begin Session",
                          "move": "Change Date or Time"]
    private var enabled = Set<String>()

    func testWorkoutJourney() throws {
        let json = try XCTUnwrap(ProcessInfo.processInfo.environment["LAGUNA_PLAN"])
        app.launchArguments = ["-RaFitDemoHome", "-RaFitDemoWorkoutDrawer"]
        app.launch()
        guard app.tabBars.firstMatch.waitForExistence(timeout: 15) else { throw LagunaFailure("No tab bar") }
        try LagunaRunner.run(Data(json.utf8), journey: "Inspect a scheduled workout", on: self)
    }

    func perform(_ action: String, inputJSON: String) throws {
        guard inputJSON == "null" else { throw LagunaFailure("Unexpected input") }
        if action == "workoutTab" { app.tabBars.firstMatch.buttons["Workout"].tap() }
        else if let label = labels[action] { app.buttons[label].firstMatch.tap() }
        else { throw LagunaFailure("Unknown action") }
    }

    // Read one tree after each tap. Ask XCTest for hittability only for enabled candidates.
    func screen() throws -> String {
        var tabs = Set<String>()
        var bars = Set<String>()
        enabled.removeAll()
        func visit(_ node: XCUIElementSnapshot) {
            if node.elementType == .navigationBar { bars.insert(node.identifier); bars.insert(node.label) }
            if node.elementType == .button && node.isEnabled {
                if node.isSelected { tabs.insert(node.label) }
                enabled.insert(node.identifier)
                enabled.insert(node.label)
            }
            for child in node.children { visit(child) }
        }
        visit(try app.snapshot())
        for title in ["Manage Workout", "Workout Overview"] where bars.contains(title) { return title }
        for tab in ["Workout", "Home"] where tabs.contains(tab) { return tab }
        throw LagunaFailure("Unknown screen")
    }

    func availableActions() throws -> Set<String> {
        Set(labels.compactMap { key, label in
            enabled.contains(label) && app.buttons[label].firstMatch.isHittable ? key : nil
        })
    }
}
