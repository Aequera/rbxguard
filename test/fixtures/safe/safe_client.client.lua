-- SAFE: a LocalScript that only READS leaderstats to update the UI. It never
-- writes currency and asks the server to do privileged work via a remote.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local player = Players.LocalPlayer
local label = script.Parent:WaitForChild("CoinsLabel")

local coins = player:WaitForChild("leaderstats"):WaitForChild("Coins")

local function refresh()
	label.Text = "Coins: " .. tostring(coins.Value)
end

coins.Changed:Connect(refresh)
refresh()

script.Parent.BuyButton.Activated:Connect(function()
	ReplicatedStorage.BuyItem:FireServer("sword", 1)
end)
