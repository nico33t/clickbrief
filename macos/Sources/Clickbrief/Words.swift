import Foundation

enum T {
    static let italian = Locale.preferredLanguages.first?.hasPrefix("it") ?? false
    private static func w(_ it: String, _ en: String) -> String { italian ? it : en }
    static let ask = w("Quale anteprima mostri?", "Which preview are you showing?")
    static let askHint = w("Queste sono accese su questo Mac.", "These are running on this Mac.")
    static let looking = w("Cerco le anteprime accese…", "Looking for running previews…")
    static let none = w("Nessuna anteprima accesa", "No preview is running")
    static let noneHint = w("Avvia il progetto: comparirà qui da solo. Oppure scrivi un indirizzo qui sotto.", "Start your project and it will appear here. Or type an address below.")
    static let field = w("Oppure scrivi un indirizzo", "Or type an address")
    static let open = w("Apri", "Open")
    static let change = w("Cambia anteprima", "Change preview")
    static let browser = w("Apri nel browser", "Open in browser")
    static let tablet = w("Usa anche da tablet o telefono", "Also use on a tablet or phone")
    static let tabletHint = w("Stessa rete Wi-Fi. Chi ha il codice vede anteprima e commenti.", "Same Wi-Fi. Whoever has the code sees the preview and the comments.")
    static let noNetwork = w("Nessuna rete trovata: collega il Mac al Wi-Fi.", "No network found: connect this Mac to Wi-Fi.")
    static let copyLink = w("Copia il link", "Copy link")
    static let copy = w("Copia il prompt", "Copy prompt")
    static let copied = w("Copiato", "Copied")
    static let folder = w("Mostra nel Finder", "Show in Finder")
    static let empty = w("Ancora nessun commento", "No comments yet")
    static let emptyHint = w("Nel browser premi «Commenta», tocca un oggetto e scrivi.", "In the browser press “Comment”, tap an object and write.")
    static let starting = w("Preparo l'anteprima…", "Preparing the preview…")
    static let retry = w("Riprova", "Try again")
    static let stopped = w("Clickbrief si è fermato.", "Clickbrief stopped.")
    static let badAddress = w("Non sembra un indirizzo. Esempio: localhost:3000", "That does not look like an address. Example: localhost:3000")
    static let noNode = w("Manca Node.js 20 o più recente. Installalo da nodejs.org, poi riprova.", "Node.js 20 or later is missing. Install it from nodejs.org, then try again.")
    static let agent = w("Claude Code", "Claude Code")
    static let agentHint = w("Riceve i commenti da solo, senza copiare il prompt.", "Gets the comments by itself, no prompt to copy.")
    static let connect = w("Collega", "Connect")
    static let connected = w("Claude Code è collegato", "Claude Code is connected")
    static let connectedHint = w("In una sessione nuova del progetto scrivi: segui i commenti di Clickbrief", "In a new session in the project write: follow the Clickbrief comments")
    static let disconnect = w("Scollega Claude Code", "Disconnect Claude Code")
    static let otherAgents = w("Copia la configurazione per altri agenti", "Copy the settings for other agents")
    static let more = w("Altre opzioni", "More options")
    static let noClaude = w("Claude Code non è installato su questo Mac. Dal menu qui accanto puoi copiare la configurazione per un altro agente.", "Claude Code is not installed on this Mac. From the menu here you can copy the settings for another agent.")
    static let notConnected = w("Collegamento non riuscito. Riprova.", "Could not connect. Try again.")
    static func state(_ s: String) -> String? { ["working": w("ci sta lavorando", "being worked on"), "asked": w("aspetta una risposta", "waiting for an answer")][s] }
    static func count(_ n: Int) -> String { italian ? (n == 1 ? "1 commento aperto" : "\(n) commenti aperti") : (n == 1 ? "1 open comment" : "\(n) open comments") }
    static func kind(_ k: String) -> String { ["change": w("Modifica", "Change"), "problem": w("Problema", "Problem"), "question": w("Domanda", "Question"), "keep": w("Da tenere", "Keep")][k] ?? k }
}
