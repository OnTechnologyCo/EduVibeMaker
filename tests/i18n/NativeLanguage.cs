using System;
using System.IO;
using System.Windows.Forms;
using BillionArcadeUi;

class NativeLanguageTest
{
    [STAThread]
    static int Main(string[] args)
    {
        try {
            string fixture = Path.Combine(Path.GetTempPath(), "arcade-language-qa-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(Path.Combine(fixture, "ui"));
            File.Copy(Path.Combine(args[0], "ui", "strings.json"), Path.Combine(fixture, "ui", "strings.json"));
            try {
                Language.Initialize(fixture, "ko", true);
                using (var form = new Form()) using (var menu = new ContextMenuStrip()) {
                    var label = new Label { Text = "설정" };
                    var input = new TextBox { Text = "사용자 입력: 한글 비밀번호" };
                    form.Controls.Add(label); form.Controls.Add(input);
                    var item = menu.Items.Add("서버 시작");
                    Language.Attach(form); Language.AttachItems(menu.Items);
                    Language.Select("en");
                    Check(label.Text == "Settings", "English label");
                    Check(item.Text == "Start server", "English tray item");
                    Check(input.Text == "사용자 입력: 한글 비밀번호", "Input preserved");
                    label.Text = "새로고침"; Check(label.Text == "Refresh", "Dynamic label");
                    Check(new Uri(Language.Url("http://localhost:18188/?lang=ko#shop")).Query == "?lang=en", "Replace query locale");
                    Language.Initialize(fixture, null, true); Check(Language.Locale == "en", "Saved locale reloaded");
                    Language.Select("ko"); Check(label.Text == "새로고침", "Restore Korean source");
                    Check(item.Text == "서버 시작", "Restore tray source");
                    Check(input.Text == "사용자 입력: 한글 비밀번호", "Input still preserved");
                }
            } finally { Directory.Delete(fixture, true); }
            Console.WriteLine("Native language persistence, reversible UI, dynamic labels, links and user input: passed");
            return 0;
        } catch (Exception error) { Console.Error.WriteLine(error.Message); return 1; }
    }
    static void Check(bool value, string label) { if (!value) throw new Exception(label); }
}
