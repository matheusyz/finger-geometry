using System.Windows;

namespace FingerGeometry.Desktop;

public partial class App : Application
{
    public LocalApiHost ApiHost { get; } = new();

    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        try
        {
            await ApiHost.StartAsync();
            var mainWindow = new MainWindow(ApiHost.BaseUrl);
            MainWindow = mainWindow;
            mainWindow.Show();
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                $"Falha ao iniciar o servidor local:\n\n{ex.Message}",
                "FingerGeometry — Erro de Inicialização",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
            Shutdown(1);
        }
    }

    protected override async void OnExit(ExitEventArgs e)
    {
        await ApiHost.DisposeAsync();
        base.OnExit(e);
    }
}
