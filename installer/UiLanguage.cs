using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using System.Web.Script.Serialization;

namespace BillionArcadeUi
{
    // Product UI only. Never register password boxes, user text, paths, or game titles.
    public static class Language
    {
        static Dictionary<string, string> words = new Dictionary<string, string>();
        static string[] phrases = new string[0];
        static Dictionary<object, string> originals = new Dictionary<object, string>();
        static bool refreshing;
        static string root;
        static bool canPersist;
        public static string Locale = "ko";
        public static event EventHandler Changed;
        public static void Initialize(string directory, string requested, bool persist)
        {
            root = directory; canPersist = persist;
            string json = null;
            var file = Path.Combine(directory, "ui", "strings.json");
            if (File.Exists(file)) json = File.ReadAllText(file, Encoding.UTF8);
            else using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("ArcadeStrings"))
                if (stream != null) using (var reader = new StreamReader(stream, Encoding.UTF8)) json = reader.ReadToEnd();
            if (json != null) words = new JavaScriptSerializer { MaxJsonLength = 4000000 }.Deserialize<Dictionary<string, string>>(json);
            phrases = words.Keys.Where(x => x.Length > 1).OrderByDescending(x => x.Length).ToArray();
            if (requested == "ko" || requested == "en") Locale = requested;
            else if (persist) try {
                var preference = new JavaScriptSerializer().Deserialize<Dictionary<string, string>>(File.ReadAllText(Path.Combine(directory, "data", "ui-language.json")));
                Locale = preference.ContainsKey("language") && preference["language"] == "en" ? "en" : "ko";
            } catch { Locale = "ko"; }
        }
        public static string Text(string value)
        {
            if (value == null || Locale != "en") return value;
            string found; if (words.TryGetValue(value, out found)) return found;
            var result = new StringBuilder();
            for (int index = 0; index < value.Length;) {
                bool match = false;
                foreach (string phrase in phrases) if (value.Length - index >= phrase.Length && String.CompareOrdinal(value, index, phrase, 0, phrase.Length) == 0) {
                    result.Append(words[phrase]); index += phrase.Length; match = true; break;
                }
                if (!match) result.Append(value[index++]);
            }
            string translated = result.ToString();
            foreach (var unit in new[] { new[] { "초", " s" }, new[] { "분", " min" }, new[] { "시간", " h" }, new[] { "개", " items" }, new[] { "회", " times" } })
                translated = Regex.Replace(translated, "(\\d[\\d,.]*)\\s*" + unit[0], "$1" + unit[1]);
            return translated;
        }
        public static void Select(string value)
        {
            Locale = value == "en" ? "en" : "ko";
            if (canPersist) SavePreference(root);
            Refresh();
            if (Changed != null) Changed(null, EventArgs.Empty);
        }
        // Installer workers may save the preference without touching UI controls.
        public static void SavePreference(string directory)
        {
                string data = Path.Combine(directory, "data"); Directory.CreateDirectory(data);
                string target = Path.Combine(data, "ui-language.json"), temp = target + "." + Guid.NewGuid().ToString("N") + ".tmp";
                File.WriteAllText(temp, "{\"language\":\"" + Locale + "\"}", new UTF8Encoding(false));
                if (File.Exists(target)) File.Replace(temp, target, null); else File.Move(temp, target);
        }
        static void Register(object item)
        {
            if (originals.ContainsKey(item)) return;
            var property = item.GetType().GetProperty("Text"); if (property == null) return;
            originals[item] = (string)property.GetValue(item, null);
            EventHandler handler = (sender, args) => {
                if (refreshing) return;
                string current = (string)property.GetValue(item, null), old = originals[item];
                if (current != Text(old)) originals[item] = current;
                refreshing = true; try { property.SetValue(item, Text(originals[item]), null); } finally { refreshing = false; }
            };
            var ev = item.GetType().GetEvent("TextChanged"); if (ev != null) ev.AddEventHandler(item, handler);
        }
        public static void Attach(Control control)
        {
            if (!(control is TextBoxBase) && !(control is NumericUpDown) && !(control is ComboBox) && !(control is ListView)) Register(control);
            foreach (Control child in control.Controls) Attach(child);
            control.ControlAdded += (sender, args) => { Attach(args.Control); Refresh(); };
            control.Disposed += (sender, args) => originals.Remove(control);
            Refresh();
        }
        public static void AttachItems(ToolStripItemCollection items)
        {
            foreach (ToolStripItem item in items) {
                if (!(item.Tag is string && (string)item.Tag == "ui-language-picker")) Register(item);
                var menu = item as ToolStripDropDownItem; if (menu != null) AttachItems(menu.DropDownItems);
                item.Disposed += (sender, args) => originals.Remove(item);
            }
            Refresh();
        }
        public static void AttachColumns(ListView.ColumnHeaderCollection columns)
        {
            foreach (ColumnHeader column in columns) Register(column);
            Refresh();
        }
        public static void Refresh()
        {
            if (refreshing) return; refreshing = true;
            try { foreach (var pair in originals.ToArray()) pair.Key.GetType().GetProperty("Text").SetValue(pair.Key, Text(pair.Value), null); }
            finally { refreshing = false; }
        }
        public static string Url(string value)
        {
            Uri uri; if (!Uri.TryCreate(value, UriKind.Absolute, out uri) || (uri.Scheme != "http" && uri.Scheme != "https" && uri.Scheme != "file")) return value;
            if (uri.Scheme == "file" && !uri.AbsolutePath.EndsWith("MANUAL.html", StringComparison.OrdinalIgnoreCase)) return value;
            var builder = new UriBuilder(uri);
            string query = Regex.Replace(builder.Query.TrimStart('?'), "(^|&)lang=[^&]*", "$1").Trim('&');
            builder.Query = (query.Length == 0 ? "" : query + "&") + "lang=" + Locale;
            return builder.Uri.AbsoluteUri;
        }
    }
    public static class Messages
    {
        public static DialogResult Show(string text) { return MessageBox.Show(Language.Text(text)); }
        public static DialogResult Show(string text, string caption) { return MessageBox.Show(Language.Text(text), Language.Text(caption)); }
        public static DialogResult Show(IWin32Window owner, string text, string caption) { return MessageBox.Show(owner, Language.Text(text), Language.Text(caption)); }
        public static DialogResult Show(string text, string caption, MessageBoxButtons buttons) { return MessageBox.Show(Language.Text(text), Language.Text(caption), buttons); }
        public static DialogResult Show(string text, string caption, MessageBoxButtons buttons, MessageBoxIcon icon) { return MessageBox.Show(Language.Text(text), Language.Text(caption), buttons, icon); }
        public static DialogResult Show(IWin32Window owner, string text, string caption, MessageBoxButtons buttons, MessageBoxIcon icon) { return MessageBox.Show(owner, Language.Text(text), Language.Text(caption), buttons, icon); }
    }
}
