namespace QuizAPI.Services.Friends
{
    /// <summary>
    /// Who has the app open: open <c>/notificationHub</c> connections per account, one per tab
    /// (docs/auth/friends.md). Never stored, and only ever shown to friends.
    /// </summary>
    // ponytail: in this process's memory, like the lobbies. Two API instances need a shared store.
    public class OnlineUsers
    {
        private readonly Dictionary<Guid, int> _connections = [];

        public void Connected(Guid userId)
        {
            lock (_connections)
                _connections[userId] = _connections.GetValueOrDefault(userId) + 1;
        }

        public void Disconnected(Guid userId)
        {
            lock (_connections)
            {
                if (_connections.GetValueOrDefault(userId) > 1) _connections[userId]--;
                else _connections.Remove(userId);
            }
        }

        public bool IsOnline(Guid userId)
        {
            lock (_connections) return _connections.ContainsKey(userId);
        }
    }
}
