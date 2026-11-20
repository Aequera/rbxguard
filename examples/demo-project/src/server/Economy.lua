-- mapped to ServerScriptService via the Rojo tree (no filename suffix)
local rs = game:GetService("ReplicatedStorage")
rs.AddCoins.OnServerEvent:Connect(function(player, coins)
    player.leaderstats.Coins.Value = player.leaderstats.Coins.Value + coins
end)
