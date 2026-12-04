// 억만 아케이드 설치 프로그램 (C# 5 / .NET Framework 4.x — Windows 기본 csc.exe로 빌드)
// 사용법:
//   BillionArcade-Setup.exe                      설치 마법사
//   ... /S /dir=경로 /port=18188 /url=http://..      조용히 설치
//       /noautostart /nofirewall /nodesktop /norun
//   uninstall.exe (또는 /uninstall) [/S] [/keepdata] 제거
//   /snap=폴더                                       마법사 화면을 PNG로 저장하고 종료(테스트용)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Management;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;
using System.Web.Script.Serialization;

[assembly: AssemblyTitle("억만 아케이드 설치")]
[assembly: AssemblyProduct("억만 아케이드")]
[assembly: AssemblyCompany("억만 아케이드")]
[assembly: AssemblyDescription("억만 아케이드 게임 포털 서버 설치 프로그램")]
[assembly: AssemblyVersion("__ASMVERSION__")]
[assembly: AssemblyFileVersion("__ASMVERSION__")]

namespace BillionArcadeSetup
{
    static class App
    {
        public const string Name = "억만 아케이드";
        public const string Id = "BillionArcade";
        public const string Version = "__VERSION__";
        public const int GameCount = __GAMECOUNT__;
        public const int PayloadMB = __PAYLOADMB__;
        public const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\BillionArcade";
        public const string ServerLinkName = "억만 아케이드 서버.lnk";
        public const string FirewallRulePrefix = "BillionArcade (TCP ";

        public static string DefaultDir { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BillionArcade"); } }
        public static string StartMenuDir { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Name); } }
        public static string StartupLink { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup), ServerLinkName); } }
        public static string DesktopLink { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), ServerLinkName); } }
    }

    class Options
    {
        public string Dir = App.DefaultDir;
        public int Port = 18188;
        public string PublicUrl = "";
        public bool AutoStart = true;
        public bool Firewall = true;
        public bool Desktop = true;
        public bool RunAfter = true;
        public bool Silent;
        public bool Uninstall;
        public bool KeepData;
        public string SnapDir;
        public string UiLanguage;
    }

    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            var o = ParseArgs(args);
            BillionArcadeUi.Language.Initialize(o.Dir, o.UiLanguage, o.SnapDir == null);
            string exeName = Path.GetFileName(Application.ExecutablePath).ToLowerInvariant();
            if (exeName.StartsWith("uninstall")) o.Uninstall = true;

            try
            {
                if (o.Uninstall) return Uninstaller.Run(o);
                if (o.Silent)
                {
                    var log = new StringBuilder();
                    var result = Installer.Install(o, (p, msg) => log.AppendLine(msg));
                    File.WriteAllText(Path.Combine(Path.GetTempPath(), "BillionArcade-setup.log"), log.ToString() + (result.Warnings.Count > 0 ? "WARN: " + string.Join(" / ", result.Warnings) : ""), Encoding.UTF8);
                    return 0;
                }
                using (var f = new SetupForm(o)) Application.Run(f);
                return 0;
            }
            catch (Exception ex)
            {
                if (o.Silent)
                {
                    File.WriteAllText(Path.Combine(Path.GetTempPath(), "BillionArcade-setup.log"), "ERROR: " + ex, Encoding.UTF8);
                    return 1;
                }
                BillionArcadeUi.Messages.Show("오류가 발생했어요.\n\n" + ex.Message, App.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }

        static Options ParseArgs(string[] args)
        {
            var o = new Options();
            var locale = args.FirstOrDefault(x => x.StartsWith("/lang=", StringComparison.OrdinalIgnoreCase));
            o.UiLanguage = locale == null ? null : locale.Substring(6).ToLowerInvariant();
            // Documentation captures use sample data only, before reading this PC's installation.
            var snap = args.FirstOrDefault(x => x.StartsWith("/snap=", StringComparison.OrdinalIgnoreCase));
            if (snap != null)
            {
                o.SnapDir = snap.Substring(6).Trim('"');
                o.Dir = @"C:\Arcade\BillionArcade";
                o.PublicUrl = "http://arcade.example.com:18188";
                Installer.SnapMode = true;
                return o;
            }
            var existing = Installer.ReadInstalledDir();
            if (existing != null) o.Dir = existing;
            foreach (var raw in args)
            {
                string a = raw.Trim();
                string lower = a.ToLowerInvariant();
                if (lower == "/s" || lower == "/silent") o.Silent = true;
                else if (lower == "/uninstall") o.Uninstall = true;
                else if (lower == "/keepdata") o.KeepData = true;
                else if (lower == "/noautostart") o.AutoStart = false;
                else if (lower == "/nofirewall") o.Firewall = false;
                else if (lower == "/nodesktop") o.Desktop = false;
                else if (lower == "/norun") o.RunAfter = false;
                else if (lower.StartsWith("/dir=")) o.Dir = a.Substring(5).Trim('"');
                else if (lower.StartsWith("/port=")) { int p; if (int.TryParse(a.Substring(6), out p)) o.Port = p; }
                else if (lower.StartsWith("/url=")) o.PublicUrl = a.Substring(5).Trim('"');
                else if (lower.StartsWith("/snap=")) o.SnapDir = a.Substring(6).Trim('"');
            }
            var cfg = Installer.ReadConfig(o.Dir);
            if (cfg != null)
            {
                if (!args.Any(x => x.ToLowerInvariant().StartsWith("/port=")) && cfg.Item1 > 0) o.Port = cfg.Item1;
                if (!args.Any(x => x.ToLowerInvariant().StartsWith("/url="))) o.PublicUrl = cfg.Item2 ?? "";
            }
            return o;
        }
    }

    class InstallResult
    {
        public bool ServerOk;
        public List<string> Warnings = new List<string>();
    }

    static class Installer
    {
        public static string ReadInstalledDir()
        {
            try
            {
                using (var k = Registry.CurrentUser.OpenSubKey(App.UninstallKey))
                {
                    var v = k == null ? null : k.GetValue("InstallLocation") as string;
                    return string.IsNullOrEmpty(v) ? null : v;
                }
            }
            catch { return null; }
        }

        public static bool IsUpgrade(string dir)
        {
            return File.Exists(Path.Combine(dir, "server.js"));
        }

        // (port, publicUrl)
        public static Tuple<int, string> ReadConfig(string dir)
        {
            try
            {
                string f = Path.Combine(dir, "config.json");
                if (!File.Exists(f)) return null;
                string t = File.ReadAllText(f, Encoding.UTF8);
                int port = 0;
                var pm = System.Text.RegularExpressions.Regex.Match(t, "\"port\"\\s*:\\s*(\\d+)");
                if (pm.Success) int.TryParse(pm.Groups[1].Value, out port);
                var um = System.Text.RegularExpressions.Regex.Match(t, "\"publicUrl\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
                return Tuple.Create(port, um.Success ? um.Groups[1].Value.Replace("\\/", "/") : "");
            }
            catch { return null; }
        }

        public static void Validate(Options o)
        {
            if (string.IsNullOrWhiteSpace(o.Dir)) throw new Exception("설치 폴더를 입력하세요.");
            o.Dir = Path.GetFullPath(o.Dir.Trim());
            if (o.Port < 1 || o.Port > 65535) throw new Exception("포트는 1~65535 사이여야 해요.");
            o.PublicUrl = (o.PublicUrl ?? "").Trim().TrimEnd('/');
            if (o.PublicUrl.Length > 0 && !o.PublicUrl.StartsWith("http://") && !o.PublicUrl.StartsWith("https://"))
                throw new Exception("외부 접속 주소는 http:// 또는 https:// 로 시작해야 해요.");
        }

        public static InstallResult Install(Options o, Action<int, string> report)
        {
            Validate(o);
            var r = new InstallResult();
            string dir = o.Dir;

            report(5, "실행 중인 서버와 트레이를 멈추는 중…");
            ProcessTools.StopInstance(dir);

            report(10, "파일 설치 중…");
            Directory.CreateDirectory(dir);
            BillionArcadeUi.Language.SavePreference(dir);
            PreservePortal(dir);
            ExtractPayload(dir, report);

            foreach (var sub in new[] { "import", @"import\done", @"import\failed", "logs" })
                Directory.CreateDirectory(Path.Combine(dir, sub));

            report(80, "설정 저장 중…");
            WriteConfig(dir, o.Port, o.PublicUrl);
            // 기존 인증서·개인키·HTTPS 설정은 업데이트 때 그대로 보존합니다.
            string httpsSettings = Path.Combine(dir, @"data\https\settings.json");
            if (!File.Exists(httpsSettings))
            {
                Directory.CreateDirectory(Path.GetDirectoryName(httpsSettings));
                File.WriteAllText(httpsSettings, "{\"enabled\":true,\"mode\":\"local\",\"hosts\":[],\"httpsPort\":18443,\"loginPort\":18444,\"challengePort\":18080,\"email\":\"\"}", new UTF8Encoding(false));
            }

            // 제거 프로그램
            string uninstallExe = Path.Combine(dir, "uninstall.exe");
            if (!string.Equals(Path.GetFullPath(Application.ExecutablePath), uninstallExe, StringComparison.OrdinalIgnoreCase))
                File.Copy(Application.ExecutablePath, uninstallExe, true);

            report(84, "바로가기 만드는 중…");
            CreateShortcuts(o);

            report(88, "프로그램 추가/제거에 등록 중…");
            RegisterUninstall(dir);

            if (o.Firewall)
            {
                report(90, "방화벽에서 포트 여는 중 (관리자 권한 확인 창이 뜰 수 있어요)…");
                string err = Firewall.Open(o.Port);
                if (err != null) r.Warnings.Add(err);
                err = Firewall.OpenHttps(dir);
                if (err != null) r.Warnings.Add(err);
            }

            if (o.RunAfter)
            {
                report(94, "서버 시작 중…");
                ProcessTools.StartTray(dir);
                r.ServerOk = ProcessTools.WaitForHealth(o.Port, 25000);
                if (!r.ServerOk) r.Warnings.Add("서버가 25초 안에 응답하지 않았어요. 포트 " + o.Port + "을(를) 다른 프로그램이 쓰고 있는지 확인하세요.");
            }
            report(100, "완료");
            return r;
        }

        static void PreservePortal(string dir)
        {
            string old = Path.Combine(dir, @"hub\index.html");
            string custom = Path.Combine(dir, @"data\hub\index.html");
            string marker = Path.Combine(dir, @"hub\.installed.sha256");
            if (!File.Exists(old)) return;
            string digest;
            using (var sha = System.Security.Cryptography.SHA256.Create()) digest = BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(old))).Replace("-", "").ToLowerInvariant();
            // First upgrade from older releases has no baseline: preserve the existing page conservatively.
            if (!File.Exists(custom) && (!File.Exists(marker) || File.ReadAllText(marker).Trim() != digest))
            {
                Directory.CreateDirectory(Path.GetDirectoryName(custom)); File.Copy(old, custom, false);
            }
            string backup = Path.Combine(dir, @"_backup\portal-" + DateTime.Now.ToString("yyyyMMdd-HHmmss-fff"));
            Directory.CreateDirectory(backup);
            foreach (string item in new[] { "server.js", @"hub\index.html" })
                if (File.Exists(Path.Combine(dir, item))) File.Copy(Path.Combine(dir, item), Path.Combine(backup, Path.GetFileName(item)), true);
        }

        static void ExtractPayload(string dir, Action<int, string> report)
        {
            string root = Path.GetFullPath(dir).TrimEnd('\\') + "\\";
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            {
                if (s == null) throw new Exception("설치 데이터가 없어요 (payload.zip).");
                using (var zip = new ZipArchive(s, ZipArchiveMode.Read))
                {
                    int total = zip.Entries.Count, i = 0;
                    foreach (var e in zip.Entries)
                    {
                        i++;
                        string target = Path.GetFullPath(Path.Combine(dir, e.FullName.Replace('/', '\\')));
                        if (!target.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new Exception("잘못된 설치 데이터 경로: " + e.FullName);
                        if (e.FullName.EndsWith("/")) { Directory.CreateDirectory(target); continue; }
                        Directory.CreateDirectory(Path.GetDirectoryName(target));
                        for (int attempt = 0; ; attempt++)
                        {
                            try
                            {
                                // 기존 배포본의 Go 라이선스 등에 남은 읽기 전용 속성만 해제합니다.
                                // ACL·개인 데이터는 변경하지 않고 현재 패키지의 파일만 교체합니다.
                                if (File.Exists(target)) File.SetAttributes(target, File.GetAttributes(target) & ~FileAttributes.ReadOnly);
                                e.ExtractToFile(target, true);
                                File.SetAttributes(target, File.GetAttributes(target) & ~FileAttributes.ReadOnly);
                                break;
                            }
                            catch (IOException) { if (attempt >= 20) throw; Thread.Sleep(250); }
                        }
                        if (i % 20 == 0 || i == total) report(10 + (int)(65.0 * i / total), "파일 설치 중… (" + i + "/" + total + ")");
                    }
                }
            }
        }

        static void WriteConfig(string dir, int port, string url)
        {
            var serializer = new JavaScriptSerializer();
            var values = new Dictionary<string, object>();
            string file = Path.Combine(dir, "config.json");
            if (File.Exists(file)) values = serializer.Deserialize<Dictionary<string, object>>(File.ReadAllText(file, Encoding.UTF8).TrimStart('\uFEFF'));
            values["port"] = port; values["publicUrl"] = url;
            string json = serializer.Serialize(values);
            File.WriteAllText(Path.Combine(dir, "config.json"), json, new UTF8Encoding(false));
        }

        static void CreateShortcuts(Options o)
        {
            string wscript = Path.Combine(Environment.SystemDirectory, "wscript.exe");
            string vbs = "\"" + Path.Combine(o.Dir, @"tray\start-tray.vbs") + "\"";
            string icon = Path.Combine(o.Dir, @"tray\arcade.ico");
            string trayDir = Path.Combine(o.Dir, "tray");

            Directory.CreateDirectory(App.StartMenuDir);
            Shortcut.Create(Path.Combine(App.StartMenuDir, App.ServerLinkName), wscript, vbs, trayDir, icon, "억만 아케이드 게임 서버 트레이");
            Shortcut.Create(Path.Combine(App.StartMenuDir, "억만 아케이드 제거.lnk"), Path.Combine(o.Dir, "uninstall.exe"), "", o.Dir, icon, "억만 아케이드 제거");
            string manual = Path.Combine(o.Dir, "MANUAL.html");
            if (File.Exists(manual)) Shortcut.Create(Path.Combine(App.StartMenuDir, "사용 설명서.lnk"), manual, "", o.Dir, icon, "억만 아케이드 사용 설명서");
            Shortcut.Create(Path.Combine(App.StartMenuDir, "게임 폴더.lnk"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), "\"" + o.Dir + "\"", o.Dir, icon, "억만 아케이드 설치 폴더");
            File.WriteAllText(Path.Combine(App.StartMenuDir, "게임 사이트 열기.url"), "[InternetShortcut]\r\nURL=http://localhost:" + o.Port + "/\r\nIconFile=" + icon + "\r\nIconIndex=0\r\n", Encoding.Default);

            if (o.AutoStart) Shortcut.Create(App.StartupLink, wscript, vbs, trayDir, icon, "억만 아케이드 게임 서버 트레이");
            else if (File.Exists(App.StartupLink) && Shortcut.TargetsDir(App.StartupLink, o.Dir)) File.Delete(App.StartupLink);  // 다른 설치의 바로가기는 건드리지 않는다

            if (o.Desktop) Shortcut.Create(App.DesktopLink, wscript, vbs, trayDir, icon, "억만 아케이드 게임 서버 트레이");
        }

        static void RegisterUninstall(string dir)
        {
            using (var k = Registry.CurrentUser.CreateSubKey(App.UninstallKey))
            {
                string un = Path.Combine(dir, "uninstall.exe");
                k.SetValue("DisplayName", App.Name + " 게임 서버");
                k.SetValue("DisplayVersion", App.Version);
                k.SetValue("Publisher", App.Name);
                k.SetValue("InstallLocation", dir);
                k.SetValue("DisplayIcon", Path.Combine(dir, @"tray\arcade.ico"));
                k.SetValue("UninstallString", "\"" + un + "\"");
                k.SetValue("QuietUninstallString", "\"" + un + "\" /S");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                k.SetValue("InstallDate", DateTime.Now.ToString("yyyyMMdd"));
                k.SetValue("EstimatedSize", (int)(DirSize(dir) / 1024), RegistryValueKind.DWord);
            }
        }

        public static long DirSize(string dir)
        {
            try { return new DirectoryInfo(dir).EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length); }
            catch { return 0; }
        }

        public static bool SnapMode;

        public static string LanUrl(int port)
        {
            if (SnapMode) return "http://192.0.2.10:" + port;  // Documentation-only example address.
            try
            {
                foreach (var ip in Dns.GetHostAddresses(Dns.GetHostName()))
                    if (ip.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(ip) && !ip.ToString().StartsWith("169.254."))
                        return "http://" + ip + ":" + port;
            }
            catch { }
            return null;
        }
    }

    static class Uninstaller
    {
        public static int Run(Options o)
        {
            string dir = Installer.ReadInstalledDir() ?? o.Dir;
            // uninstall.exe로 실행됐으면 그 폴더가 설치 폴더
            string exeDir = Path.GetDirectoryName(Application.ExecutablePath);
            if (File.Exists(Path.Combine(exeDir, "server.js"))) dir = exeDir;

            bool keepData = o.KeepData;
            if (!o.Silent)
            {
                var ans = BillionArcadeUi.Messages.Show(App.Name + " 게임 서버를 제거할까요?\n\n설치 폴더: " + dir, App.Name + " 제거", MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                if (ans != DialogResult.Yes) return 0;
                var keep = BillionArcadeUi.Messages.Show("게임·설정·AI 대화·수정한 메인 화면을 남겨둘까요?\n\n[예] 남겨두기   [아니요] 모두 삭제", App.Name + " 제거", MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                keepData = keep == DialogResult.Yes;
            }

            ProcessTools.StopInstance(dir);
            int port = 0;
            var cfg = Installer.ReadConfig(dir);
            if (cfg != null) port = cfg.Item1;

            foreach (var f in new[] { App.StartupLink, App.DesktopLink })
            {
                try { if (File.Exists(f) && Shortcut.TargetsDir(f, dir)) File.Delete(f); } catch { }
            }
            try { if (Directory.Exists(App.StartMenuDir)) Directory.Delete(App.StartMenuDir, true); } catch { }
            try { Registry.CurrentUser.DeleteSubKeyTree(App.UninstallKey, false); } catch { }
            if (port > 0 && Firewall.Exists(port)) Firewall.Remove(port);
            Firewall.RemoveHttps();

            string[] dataItems = { "titles", "import", "config.json", "_backup", "_trash", "data" };
            string self = Path.GetFullPath(Application.ExecutablePath);
            foreach (var entry in Directory.Exists(dir) ? Directory.EnumerateFileSystemEntries(dir).ToList() : new List<string>())
            {
                string name = Path.GetFileName(entry);
                if (keepData && dataItems.Contains(name, StringComparer.OrdinalIgnoreCase)) continue;
                if (string.Equals(Path.GetFullPath(entry), self, StringComparison.OrdinalIgnoreCase)) continue;
                try
                {
                    if (Directory.Exists(entry)) Directory.Delete(entry, true); else File.Delete(entry);
                }
                catch { }
            }

            // 실행 중인 uninstall.exe와 빈 폴더는 종료 후에 지운다
            bool selfInDir = self.StartsWith(Path.GetFullPath(dir).TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);
            string cleanup = "/c ping 127.0.0.1 -n 3 > nul"
                + (selfInDir ? " & del /f /q \"" + self + "\"" : "")
                + (keepData ? "" : " & rmdir /s /q \"" + dir + "\"");
            if (selfInDir || !keepData)
            {
                var psi = new ProcessStartInfo("cmd.exe", cleanup) { CreateNoWindow = true, UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden };
                Process.Start(psi);
            }

            if (!o.Silent)
                BillionArcadeUi.Messages.Show(App.Name + " 게임 서버를 제거했어요." + (keepData ? "\n\n게임과 설정은 남겨뒀어요:\n" + dir : ""), App.Name + " 제거", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 0;
        }
    }

    static class ProcessTools
    {
        public static void StopInstance(string dir)
        {
            string d = Path.GetFullPath(dir).TrimEnd('\\').ToLowerInvariant();
            try
            {
                using (var searcher = new ManagementObjectSearcher("SELECT ProcessId, Name, CommandLine, ExecutablePath FROM Win32_Process WHERE Name='powershell.exe' OR Name='node.exe' OR Name='wscript.exe' OR Name='ArcadeHttps.exe' OR Name='ArcadeTunnel.exe'"))
                {
                    // 트레이 먼저(서버를 다시 켜지 않도록), 그다음 서버
                    var list = searcher.Get().Cast<ManagementObject>().Select(m => new
                    {
                        Id = Convert.ToInt32(m["ProcessId"]),
                        Name = (m["Name"] as string ?? "").ToLowerInvariant(),
                        Cmd = (m["CommandLine"] as string ?? "").ToLowerInvariant(),
                        Exe = (m["ExecutablePath"] as string ?? "").ToLowerInvariant()
                    }).ToList();
                    var trays = list.Where(p => p.Name != "node.exe" && p.Cmd.Contains(d + "\\tray\\"));
                    var servers = list.Where(p => p.Name == "node.exe" && (p.Exe.StartsWith(d + "\\") || p.Cmd.Contains(d + "\\")));
                    var helpers = list.Where(p => (p.Name == "arcadehttps.exe" || p.Name == "arcadetunnel.exe") && p.Exe.StartsWith(d + "\\runtime\\"));
                    foreach (var p in trays.Concat(servers).Concat(helpers).ToList())
                    {
                        try { var proc = Process.GetProcessById(p.Id); proc.Kill(); proc.WaitForExit(5000); } catch { }
                    }
                }
            }
            catch { }
        }

        public static void StartTray(string dir)
        {
            var psi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "wscript.exe"), "\"" + Path.Combine(dir, @"tray\start-tray.vbs") + "\"")
            {
                WorkingDirectory = Path.Combine(dir, "tray"),
                UseShellExecute = false
            };
            Process.Start(psi);
        }

        public static bool WaitForHealth(int port, int timeoutMs)
        {
            var sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                try
                {
                    var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/healthz");
                    req.Timeout = 1500;
                    req.Proxy = null;
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    using (var rd = new StreamReader(resp.GetResponseStream()))
                        if (rd.ReadToEnd().Trim() == "ok") return true;
                }
                catch { }
                Thread.Sleep(500);
            }
            return false;
        }
    }

    static class Firewall
    {
        public static string OpenHttps(string dir)
        {
            string binary = Path.Combine(dir, @"runtime\ArcadeHttps.exe");
            string cmd = "/c netsh advfirewall firewall delete rule name=\"BillionArcade HTTPS\" >nul 2>&1 & netsh advfirewall firewall add rule name=\"BillionArcade HTTPS\" dir=in action=allow protocol=TCP program=\"" + binary + "\"";
            return RunElevated(cmd) ? null : "HTTPS 방화벽 허용이 취소되었습니다. Windows 방화벽에서 runtime\\ArcadeHttps.exe의 TCP 수신을 허용하세요.";
        }
        public static void RemoveHttps() { RunElevated("/c netsh advfirewall firewall delete rule name=\"BillionArcade HTTPS\""); }
        static string RuleName(int port) { return App.FirewallRulePrefix + port + ")"; }

        public static bool Exists(int port)
        {
            try
            {
                var psi = new ProcessStartInfo("netsh", "advfirewall firewall show rule name=\"" + RuleName(port) + "\"") { CreateNoWindow = true, UseShellExecute = false, RedirectStandardOutput = true };
                using (var p = Process.Start(psi)) { p.StandardOutput.ReadToEnd(); p.WaitForExit(); return p.ExitCode == 0; }
            }
            catch { return false; }
        }

        // 성공하면 null, 실패하면 이유
        public static string Open(int port)
        {
            if (Exists(port)) return null;
            string cmd = "/c netsh advfirewall firewall add rule name=\"" + RuleName(port) + "\" dir=in action=allow protocol=TCP localport=" + port;
            return RunElevated(cmd) ? null : "방화벽 규칙을 추가하지 못했어요(관리자 권한 거부). 다른 기기에서 접속하려면 Windows 방화벽에서 TCP " + port + " 포트를 열어주세요.";
        }

        public static void Remove(int port)
        {
            RunElevated("/c netsh advfirewall firewall delete rule name=\"" + RuleName(port) + "\"");
        }

        static bool RunElevated(string args)
        {
            try
            {
                var psi = new ProcessStartInfo("cmd.exe", args) { Verb = "runas", UseShellExecute = true, WindowStyle = ProcessWindowStyle.Hidden };
                using (var p = Process.Start(psi)) { p.WaitForExit(30000); return p.ExitCode == 0; }
            }
            catch { return false; }
        }
    }

    static class Shortcut
    {
        static object Shell()
        {
            return Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        }

        public static void Create(string path, string target, string args, string workDir, string icon, string description)
        {
            object shell = Shell();
            object lnk = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { path });
            Type t = lnk.GetType();
            t.InvokeMember("TargetPath", BindingFlags.SetProperty, null, lnk, new object[] { target });
            t.InvokeMember("Arguments", BindingFlags.SetProperty, null, lnk, new object[] { args });
            t.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, lnk, new object[] { workDir });
            t.InvokeMember("Description", BindingFlags.SetProperty, null, lnk, new object[] { description });
            if (File.Exists(icon)) t.InvokeMember("IconLocation", BindingFlags.SetProperty, null, lnk, new object[] { icon + ",0" });
            t.InvokeMember("Save", BindingFlags.InvokeMethod, null, lnk, null);
        }

        public static bool TargetsDir(string path, string dir)
        {
            try
            {
                object shell = Shell();
                object lnk = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { path });
                string args = (string)lnk.GetType().InvokeMember("Arguments", BindingFlags.GetProperty, null, lnk, null);
                return (args ?? "").IndexOf(Path.GetFullPath(dir).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase) >= 0;
            }
            catch { return false; }
        }
    }

    // ---------------- 설치 마법사 UI ----------------
    class SetupForm : Form
    {
        static readonly Color Accent = Color.FromArgb(124, 58, 237);
        static readonly Color Accent2 = Color.FromArgb(236, 72, 153);
        static readonly Color Ink = Color.FromArgb(30, 27, 58);
        static readonly Color Muted = Color.FromArgb(107, 103, 140);
        static readonly Color Line = Color.FromArgb(226, 224, 240);

        readonly Options opt;
        readonly bool upgrade;
        Panel header, body, footer;
        Panel pageOptions, pageProgress, pageDone;
        TextBox txtDir, txtUrl;
        NumericUpDown numPort;
        CheckBox chkAuto, chkFw, chkDesk, chkRun;
        Button btnPrimary, btnCancel, btnBrowse;
        ProgressBar bar;
        Label lblStep, lblDoneTitle, lblDoneText;
        FlowLayoutPanel doneLinks;
        string headerSub;
        int page;

        public SetupForm(Options o)
        {
            opt = o;
            upgrade = o.SnapDir == null && Installer.IsUpgrade(o.Dir);
            Text = App.Name + " 설치";
            Font = new Font("Malgun Gothic", 9.5f);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(620, 600);
            BackColor = Color.White;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            headerSub = o.SnapDir != null ? "사용 설명서 예시 · 경로·주소·키는 예시 값입니다" : upgrade ? "이미 설치돼 있어요 · 버전 " + App.Version + "으로 업데이트" : "게임 포털 서버 설치 · 버전 " + App.Version;
            BuildHeader();
            BuildFooter();
            body = new Panel { Dock = DockStyle.Fill, Padding = new Padding(28, 18, 28, 8), BackColor = Color.White };
            Controls.Add(body);
            body.BringToFront();
            BuildOptionsPage();
            BuildProgressPage();
            BuildDonePage();
            ShowPage(0);
            BillionArcadeUi.Language.Attach(this);

            if (o.SnapDir != null) { Installer.SnapMode = true; Shown += (s, e) => Snap(); }
        }

        void BuildHeader()
        {
            header = new Panel { Dock = DockStyle.Top, Height = 104 };
            header.Paint += (s, e) =>
            {
                var g = e.Graphics;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
                using (var br = new LinearGradientBrush(header.ClientRectangle, Accent, Accent2, 10f)) g.FillRectangle(br, header.ClientRectangle);
                using (var glow = new SolidBrush(Color.FromArgb(28, 255, 255, 255)))
                {
                    g.FillEllipse(glow, header.Width - 170, -60, 220, 220);
                    g.FillEllipse(glow, header.Width - 90, 30, 140, 140);
                }
                DrawLogo(g, new Rectangle(26, 24, 56, 56));
                using (var f1 = new Font("Malgun Gothic", 20f, FontStyle.Bold))
                using (var f2 = new Font("Malgun Gothic", 10f))
                {
                    TextRenderer.DrawText(g, BillionArcadeUi.Language.Text(App.Name), f1, new Point(94, 24), Color.White, TextFormatFlags.NoPadding);
                    TextRenderer.DrawText(g, BillionArcadeUi.Language.Text(headerSub), f2, new Rectangle(96, 62, 490, 36), Color.FromArgb(235, 255, 255, 255), TextFormatFlags.NoPadding | TextFormatFlags.WordBreak);
                }
            };
            var language = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Location = new Point(493, 14), Size = new Size(110, 26) };
            language.Items.AddRange(new object[] { "한국어", "English" });
            language.SelectedIndex = BillionArcadeUi.Language.Locale == "en" ? 1 : 0;
            language.SelectedIndexChanged += (s, e) => { BillionArcadeUi.Language.Select(language.SelectedIndex == 1 ? "en" : "ko"); header.Invalidate(); };
            header.Controls.Add(language);
            header.Resize += (s, e) => header.Invalidate();
            Controls.Add(header);
        }

        static void DrawLogo(Graphics g, Rectangle r)
        {
            using (var path = RoundRect(r, 16))
            using (var br = new SolidBrush(Color.FromArgb(60, 255, 255, 255)))
                g.FillPath(br, path);
            using (var w = new SolidBrush(Color.White))
            using (var c = new SolidBrush(Accent))
            {
                var pad = new Rectangle(r.X + 9, r.Y + 17, r.Width - 18, r.Height - 32);
                using (var p2 = RoundRect(pad, pad.Height / 2)) g.FillPath(w, p2);
                int cx = pad.X + pad.Height / 2 + 2, cy = pad.Y + pad.Height / 2;
                g.FillRectangle(c, cx - 7, cy - 2, 14, 4);
                g.FillRectangle(c, cx - 2, cy - 7, 4, 14);
                g.FillEllipse(c, pad.Right - 17, cy - 7, 6, 6);
                g.FillEllipse(c, pad.Right - 11, cy + 1, 6, 6);
            }
        }

        static GraphicsPath RoundRect(Rectangle r, int radius)
        {
            int d = radius * 2;
            var p = new GraphicsPath();
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        void BuildFooter()
        {
            footer = new Panel { Dock = DockStyle.Bottom, Height = 64, BackColor = Color.FromArgb(248, 247, 253) };
            footer.Paint += (s, e) => { using (var pen = new Pen(Line)) e.Graphics.DrawLine(pen, 0, 0, footer.Width, 0); };
            btnPrimary = MakeButton(upgrade ? "업데이트" : "설치", true);
            btnCancel = MakeButton("취소", false);
            btnPrimary.Size = new Size(132, 40);
            btnCancel.Size = new Size(96, 40);
            footer.Controls.Add(btnPrimary);
            footer.Controls.Add(btnCancel);
            footer.Resize += (s, e) =>
            {
                btnPrimary.Location = new Point(footer.Width - btnPrimary.Width - 24, 12);
                btnCancel.Location = new Point(btnPrimary.Left - btnCancel.Width - 10, 12);
            };
            btnPrimary.Click += (s, e) => OnPrimary();
            btnCancel.Click += (s, e) => Close();
            Controls.Add(footer);
        }

        static Button MakeButton(string text, bool primary)
        {
            var b = new Button
            {
                Text = text,
                FlatStyle = FlatStyle.Flat,
                Cursor = Cursors.Hand,
                Font = new Font("Malgun Gothic", 10f, primary ? FontStyle.Bold : FontStyle.Regular),
                BackColor = primary ? Accent : Color.White,
                ForeColor = primary ? Color.White : Ink,
                UseVisualStyleBackColor = false
            };
            b.FlatAppearance.BorderColor = primary ? Accent : Line;
            b.FlatAppearance.BorderSize = 1;
            b.FlatAppearance.MouseOverBackColor = primary ? Color.FromArgb(109, 40, 217) : Color.FromArgb(243, 241, 252);
            return b;
        }

        Label SectionLabel(string text, int y)
        {
            var l = new Label { Text = text, AutoSize = true, Location = new Point(0, y), ForeColor = Ink, Font = new Font("Malgun Gothic", 10f, FontStyle.Bold) };
            return l;
        }

        Label HintLabel(string text, int y)
        {
            return new Label { Text = text, AutoSize = false, Size = new Size(560, 20), Location = new Point(0, y), ForeColor = Muted, Font = new Font("Malgun Gothic", 8.75f) };
        }

        void BuildOptionsPage()
        {
            pageOptions = new Panel { Dock = DockStyle.Fill, BackColor = Color.White };
            int y = 0;
            pageOptions.Controls.Add(SectionLabel("설치 폴더", y));
            txtDir = new TextBox { Text = opt.Dir, Location = new Point(0, y + 26), Size = new Size(462, 26), Enabled = !upgrade };
            btnBrowse = MakeButton("찾아보기…", false);
            btnBrowse.Location = new Point(470, y + 24); btnBrowse.Size = new Size(94, 30); btnBrowse.Enabled = !upgrade;
            btnBrowse.Click += (s, e) =>
            {
                using (var dlg = new FolderBrowserDialog { Description = "설치할 폴더를 선택하세요", SelectedPath = txtDir.Text })
                    if (dlg.ShowDialog(this) == DialogResult.OK) txtDir.Text = Path.Combine(dlg.SelectedPath, "BillionArcade");
            };
            pageOptions.Controls.Add(txtDir);
            pageOptions.Controls.Add(btnBrowse);
            pageOptions.Controls.Add(HintLabel(upgrade ? "업데이트할 때는 기존 폴더를 그대로 써요. 직접 추가한 게임과 설정은 유지돼요." : "관리자 권한 없이 현재 사용자 폴더에 설치돼요.", y + 56));

            y = 92;
            pageOptions.Controls.Add(SectionLabel("포트", y));
            numPort = new NumericUpDown { Minimum = 1, Maximum = 65535, Value = opt.Port, Location = new Point(0, y + 26), Size = new Size(110, 26) };
            pageOptions.Controls.Add(numPort);
            pageOptions.Controls.Add(HintLabel("다른 기기: http://이PC주소:포트 · 인터넷에서 접속하려면 공유기 포트포워딩 필요", y + 56));

            y = 180;
            pageOptions.Controls.Add(SectionLabel("외부 접속 주소 (선택)", y));
            txtUrl = new TextBox { Text = opt.PublicUrl, Location = new Point(0, y + 26), Size = new Size(564, 26) };
            pageOptions.Controls.Add(txtUrl);
            pageOptions.Controls.Add(HintLabel("예: http://arcade.example.com:18188 — 사이트 열기와 주소 복사에 쓰여요", y + 56));

            y = 266;
            pageOptions.Controls.Add(SectionLabel("추가 옵션", y));
            chkAuto = MakeCheck("윈도우 시작 시 자동 실행", opt.AutoStart, 0, y + 28);
            chkFw = MakeCheck("방화벽에서 포트 열기 (관리자 확인 창)", opt.Firewall, 290, y + 28);
            chkDesk = MakeCheck("바탕화면 바로가기", opt.Desktop, 0, y + 58);
            chkRun = MakeCheck("설치 후 바로 실행", opt.RunAfter, 290, y + 58);

            var info = new Label
            {
                AutoSize = false, Location = new Point(0, y + 100), Size = new Size(564, 22), ForeColor = Muted,
                Text = "포함: 게임 " + App.GameCount + "개 · Node.js 런타임 · 트레이 관리 프로그램 · 필요 공간 약 " + App.PayloadMB + "MB"
            };
            pageOptions.Controls.Add(info);
            body.Controls.Add(pageOptions);
        }

        CheckBox MakeCheck(string text, bool on, int x, int y)
        {
            var c = new CheckBox { Text = text, Checked = on, AutoSize = true, Location = new Point(x, y), ForeColor = Ink };
            pageOptions.Controls.Add(c);
            return c;
        }

        void BuildProgressPage()
        {
            pageProgress = new Panel { Dock = DockStyle.Fill, BackColor = Color.White };
            var title = new Label { Text = upgrade ? "업데이트하는 중이에요" : "설치하는 중이에요", AutoSize = true, Location = new Point(0, 40), Font = new Font("Malgun Gothic", 15f, FontStyle.Bold), ForeColor = Ink };
            lblStep = new Label { Text = "준비 중…", AutoSize = false, Size = new Size(564, 24), Location = new Point(0, 92), ForeColor = Muted };
            bar = new ProgressBar { Location = new Point(0, 124), Size = new Size(564, 14), Style = ProgressBarStyle.Continuous };
            pageProgress.Controls.Add(title);
            pageProgress.Controls.Add(lblStep);
            pageProgress.Controls.Add(bar);
            body.Controls.Add(pageProgress);
        }

        void BuildDonePage()
        {
            pageDone = new Panel { Dock = DockStyle.Fill, BackColor = Color.White };
            lblDoneTitle = new Label { AutoSize = true, Location = new Point(0, 18), Font = new Font("Malgun Gothic", 15f, FontStyle.Bold), ForeColor = Ink };
            lblDoneText = new Label { AutoSize = false, Location = new Point(0, 58), Size = new Size(564, 110), ForeColor = Muted };
            doneLinks = new FlowLayoutPanel { Location = new Point(0, 176), Size = new Size(564, 150), FlowDirection = FlowDirection.TopDown, WrapContents = false };
            pageDone.Controls.Add(lblDoneTitle);
            pageDone.Controls.Add(lblDoneText);
            pageDone.Controls.Add(doneLinks);
            body.Controls.Add(pageDone);
        }

        void ShowPage(int p)
        {
            page = p;
            pageOptions.Visible = p == 0;
            pageProgress.Visible = p == 1;
            pageDone.Visible = p == 2;
            btnCancel.Visible = p == 0;
            btnPrimary.Enabled = p != 1;
            btnPrimary.Text = p == 2 ? "마침" : (upgrade ? "업데이트" : "설치");
            ControlBox = p != 1;
        }

        void OnPrimary()
        {
            if (opt.SnapDir != null) return; // Capture mode never installs or activates a license.
            if (page == 2) { Close(); return; }
            opt.Dir = txtDir.Text;
            if (opt.SnapDir == null) BillionArcadeUi.Language.Initialize(opt.Dir, BillionArcadeUi.Language.Locale, true);
            opt.Port = (int)numPort.Value;
            opt.PublicUrl = txtUrl.Text;
            opt.AutoStart = chkAuto.Checked;
            opt.Firewall = chkFw.Checked;
            opt.Desktop = chkDesk.Checked;
            opt.RunAfter = chkRun.Checked;
            try { Installer.Validate(opt); }
            catch (Exception ex) { BillionArcadeUi.Messages.Show(this, ex.Message, App.Name, MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }

            ShowPage(1);
            var worker = new Thread(() =>
            {
                try
                {
                    var result = Installer.Install(opt, (pct, msg) => BeginInvoke((Action)(() => { bar.Value = Math.Max(0, Math.Min(100, pct)); lblStep.Text = msg; })));
                    BeginInvoke((Action)(() => ShowDone(result, null)));
                }
                catch (Exception ex)
                {
                    BeginInvoke((Action)(() => ShowDone(null, ex)));
                }
            });
            worker.IsBackground = true;
            worker.SetApartmentState(ApartmentState.STA);
            worker.Start();
        }

        void ShowDone(InstallResult r, Exception error)
        {
            doneLinks.Controls.Clear();
            if (error != null)
            {
                lblDoneTitle.Text = "설치하지 못했어요";
                lblDoneTitle.ForeColor = Color.Firebrick;
                lblDoneText.Text = error.Message + "\n\n설치 프로그램을 다시 실행해 보세요.";
                ShowPage(2);
                return;
            }
            lblDoneTitle.Text = upgrade ? "업데이트 완료!" : "설치 완료!";
            var sb = new StringBuilder();
            if (opt.RunAfter) sb.AppendLine(r.ServerOk ? "게임 서버가 실행 중이에요. 작업 표시줄 오른쪽 아래 트레이 아이콘(초록색 게임패드)으로 상태를 확인하고 게임을 관리할 수 있어요." : "설치는 끝났지만 서버 시작을 확인하지 못했어요.");
            else sb.AppendLine("시작 메뉴의 '억만 아케이드 서버'로 실행할 수 있어요.");
            sb.AppendLine("새 게임은 설치 폴더의 import 폴더에 zip을 넣으면 자동으로 등록돼요.");
            sb.AppendLine("사용법과 AI로 게임을 만드는 방법은 사용 설명서에 있어요.");
            foreach (var w in r.Warnings) sb.AppendLine("⚠ " + w);
            lblDoneText.Text = sb.ToString();

            AddLink("이 PC에서 열기  http://localhost:" + opt.Port, "http://localhost:" + opt.Port + "/");
            AddLink("관리자 · MCP 연결", "http://127.0.0.1:" + opt.Port + "/admin");
            AddLink("HTTPS · 인증서 설정", "http://127.0.0.1:" + (opt.Port + 1) + "/https.html");
            var lan = Installer.LanUrl(opt.Port);
            if (lan != null) AddLink("같은 네트워크에서  " + lan, lan + "/");
            if (opt.PublicUrl.Length > 0) AddLink("외부 주소  " + opt.PublicUrl, opt.PublicUrl + "/");
            if (opt.SnapDir != null || File.Exists(Path.Combine(opt.Dir, "MANUAL.html"))) AddLink("사용 설명서 열기 (AI로 게임 만들기 포함)", Path.Combine(opt.Dir, "MANUAL.html"));
            AddLink("설치 폴더 열기", opt.Dir);
            ShowPage(2);
        }

        void AddLink(string text, string target)
        {
            var l = new LinkLabel { Text = text, AutoSize = true, Margin = new Padding(0, 4, 0, 6), LinkColor = Accent, ActiveLinkColor = Accent2, Font = new Font("Malgun Gothic", 10f) };
            l.LinkClicked += (s, e) => { try { Process.Start(BillionArcadeUi.Language.Url(target)); } catch { } };
            doneLinks.Controls.Add(l);
        }

        // 테스트용: 각 화면을 PNG로 저장
        void Snap()
        {
            Directory.CreateDirectory(opt.SnapDir);
            Action<string> save = name =>
            {
                Application.DoEvents();
                using (var bmp = new Bitmap(Width, Height))
                {
                    DrawToBitmap(bmp, new Rectangle(0, 0, Width, Height));
                    bmp.Save(Path.Combine(opt.SnapDir, name + ".png"), System.Drawing.Imaging.ImageFormat.Png);
                }
            };
            ShowPage(0); save("1-options");
            ShowPage(1); bar.Value = 62; lblStep.Text = "파일 설치 중… (412/664)"; save("2-progress");
            var fake = new InstallResult { ServerOk = true };
            ShowDone(fake, null); save("3-done");
            Close();
        }
    }
}
