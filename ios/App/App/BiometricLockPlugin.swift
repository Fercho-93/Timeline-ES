// «Proteger con Face ID» en iPhone: al abrir la app (o volver a ella), el juego pide la cara antes de dejar
// jugar. Si Face ID falla o no está configurado, el sistema ofrece el código del iPhone.
import Foundation
import Capacitor
import LocalAuthentication

@objc(BiometricLockPlugin)
public class BiometricLockPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BiometricLockPlugin"
    public let jsName = "BiometricLock"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "availability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authenticate", returnType: CAPPluginReturnPromise)
    ]

    // Qué hay en este iPhone: `faceID`, `touchID` u `opticID`, y si se puede usar (con la cara o, si no, con el código).
    @objc func availability(_ call: CAPPluginCall) {
        let context = LAContext()
        var error: NSError?
        let biometrics = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
        let owner = LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)
        var type = "none"
        switch context.biometryType {
        case .faceID: type = "faceID"
        case .touchID: type = "touchID"
        default:
            if #available(iOS 17.0, *), context.biometryType == .opticID { type = "opticID" }
        }
        call.resolve(["enabled": owner, "biometrics": biometrics, "type": type])
    }

    // Con `.deviceOwnerAuthentication` el sistema pide Face ID y, si falla, deja usar el código del iPhone:
    // nadie se queda fuera de su propia app por no reconocerle la cara.
    @objc func authenticate(_ call: CAPPluginCall) {
        let english = call.getString("language") == "en"
        let reason = call.getString("reason") ?? (english ? "Unlock Continuum" : "Desbloquea Continuum")
        DispatchQueue.main.async {
            let context = LAContext()
            context.localizedCancelTitle = english ? "Cancel" : "Cancelar"
            context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { ok, error in
                if ok { call.resolve(["ok": true]); return }
                let code = (error as? LAError)?.code
                if code == .userCancel || code == .systemCancel || code == .appCancel {
                    call.reject(english ? "Cancelled" : "Cancelado", "biometric/cancelled")
                } else {
                    let fallback = english ? "We couldn’t verify your identity." : "No se pudo comprobar tu identidad."
                    call.reject(error?.localizedDescription ?? fallback, "biometric/failed")
                }
            }
        }
    }
}
