using System.IO;
using System.Windows;
using Microsoft.Web.WebView2.Core;

namespace FingerGeometry.Desktop;

public partial class MainWindow : Window
{
    private readonly string _apiBaseUrl;

    public MainWindow(string apiBaseUrl)
    {
        _apiBaseUrl = apiBaseUrl;
        InitializeComponent();
        Loaded += OnLoaded;
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        try
        {
            var userDataFolder = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "FingerGeometry",
                "WebView2");

            var env = await CoreWebView2Environment.CreateAsync(null, userDataFolder);
            await WebView.EnsureCoreWebView2Async(env);

            WebView.CoreWebView2.Settings.IsStatusBarEnabled = false;
            WebView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;

            WebView.CoreWebView2.PermissionRequested += (_, args) =>
            {
                if (args.PermissionKind is CoreWebView2PermissionKind.Camera
                    or CoreWebView2PermissionKind.Microphone
                    or CoreWebView2PermissionKind.Autoplay)
                {
                    args.State = CoreWebView2PermissionState.Allow;
                }
            };

            var devUrl = Environment.GetEnvironmentVariable("GEOMETRY_DEV_URL");
            var targetUrl = !string.IsNullOrWhiteSpace(devUrl)
                ? $"{devUrl.TrimEnd('/')}/?api={Uri.EscapeDataString(_apiBaseUrl)}"
                : _apiBaseUrl;

            WebView.Source = new Uri(targetUrl);
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                $"Não foi possível inicializar o WebView2.\nVerifique se o Microsoft Edge WebView2 Runtime está instalado.\n\nDetalhes: {ex.Message}",
                "FingerGeometry — WebView2",
                MessageBoxButton.OK,
                MessageBoxImage.Warning);
        }
    }
}
