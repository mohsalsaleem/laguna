// Include only in a UI test target. The test owns launch, reset and teardown.
import Foundation

@MainActor
protocol LagunaDriver {
    func perform(_ action: String, inputJSON: String) throws
    func simulate(_ action: String, inputJSON: String) throws
    func screen() throws -> String
    func availableActions() throws -> Set<String>
    func assertField(_ field: String, expectedJSON: String) throws
}

extension LagunaDriver {
    func simulate(_ action: String, inputJSON: String) throws { throw LagunaFailure("Unbound simulation: \(action)") }
    func availableActions() throws -> Set<String> { throw LagunaFailure("Missing action observations") }
    func assertField(_ field: String, expectedJSON: String) throws { throw LagunaFailure("Unbound field: \(field)") }
}

struct LagunaFailure: Error, CustomStringConvertible, LocalizedError {
    let description: String
    init(_ message: String) { description = message }
    var errorDescription: String? { description }
}

enum LagunaRunner {
    private struct Plan: Decodable {
        let format: String
        let journeys: [Journey]
    }
    private struct Journey: Decodable {
        let name: String
        let checkpoints: [Point]
    }
    private struct Point: Decodable {
        let screen: String
        let action, input: String?
        let simulation: Bool?
        let available, unavailable: [String]
        let actions: [String]?
        let fields: [String: String]
    }

    @MainActor
    static func run(_ data: Data, journey name: String, on driver: LagunaDriver) throws {
        let plan = try JSONDecoder().decode(Plan.self, from: data)
        guard plan.format == "laguna.native.v1", let journey = plan.journeys.first(where: { $0.name == name }),
              journey.checkpoints.count >= 2 else { throw LagunaFailure("Missing or invalid journey: \(name)") }
        for (index, point) in journey.checkpoints.enumerated() {
            do {
                if index > 0 {
                    guard let action = point.action, let input = point.input, let simulation = point.simulation
                    else { throw LagunaFailure("Malformed step") }
                    if simulation { try driver.simulate(action, inputJSON: input) }
                    else { try driver.perform(action, inputJSON: input) }
                }
                let screen = try driver.screen()
                guard screen == point.screen else { throw LagunaFailure("Expected \(point.screen), saw \(screen)") }
                if point.actions != nil || !point.available.isEmpty || !point.unavailable.isEmpty {
                    let actual = try driver.availableActions()
                    let missing = Set(point.actions ?? point.available).subtracting(actual)
                    let extra = point.actions.map { actual.subtracting($0) } ?? actual.intersection(point.unavailable)
                    guard missing.isEmpty, extra.isEmpty else {
                        throw LagunaFailure("Missing \(missing.sorted()), unexpected \(extra.sorted())")
                    }
                }
                for (key, value) in point.fields.sorted(by: { $0.key < $1.key }) {
                    try driver.assertField(key, expectedJSON: value)
                }
            } catch {
                throw LagunaFailure("\(name), step \(index) (\(point.action ?? "start")): \(error)")
            }
        }
    }
}
