package net.okocraft.togglebeaconparticle;

import com.destroystokyo.paper.event.block.BeaconEffectEvent;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.plugin.java.JavaPlugin;
import org.jspecify.annotations.NullMarked;

@NullMarked
public class ToggleBeaconParticle extends JavaPlugin implements Listener {

    private HidingStore hiding;

    @Override
    public void onEnable() {
        this.hiding = new HidingStore(this.getDataFolder().toPath().resolve("players.txt"), this.getLogger());
        this.hiding.load();
        this.getServer().getPluginManager().registerEvents(this, this);
    }

    @Override
    public void onDisable() {
        if (this.hiding != null) {
            this.hiding.save();
        }
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof Player player)) {
            sender.sendMessage(Component.text("This command can only be executed by the player.", NamedTextColor.RED));
            return true;
        }

        if (!sender.hasPermission("togglebeaconparticle.command")) {
            sender.sendMessage(Component.text("You don't have the permission to execute this command.", NamedTextColor.RED));
            return true;
        }

        Component toggledTo = this.hiding.toggle(player.getUniqueId()) ?
                Component.text("off", NamedTextColor.RED) :
                Component.text("on", NamedTextColor.GREEN);

        sender.sendMessage(Component.textOfChildren(
                Component.text("Beacon effect particle turned ", NamedTextColor.GRAY),
                toggledTo
        ));

        return true;
    }

    @EventHandler(priority = EventPriority.HIGH)
    public void onBeaconEffect(BeaconEffectEvent event) {
        if (this.hiding.contains(event.getPlayer().getUniqueId())) {
            event.setEffect(event.getEffect().withParticles(false));
        }
    }
}
